-- Daily butaw collection can continue after a member reaches the annual activation threshold.
-- The threshold changes membership status; it is not a yearly collection cap.
alter table public.members
  drop constraint if exists members_butaw_paid_amount_check;
alter table public.members
  drop constraint if exists members_butaw_paid_amount_nonnegative;
alter table public.members
  add constraint members_butaw_paid_amount_nonnegative check (butaw_paid_amount >= 0);

alter table public.member_butaw_payments
  drop constraint if exists member_butaw_payments_amount_pesos_check;
alter table public.member_butaw_payments
  drop constraint if exists member_butaw_payments_amount_pesos_step_check;
alter table public.member_butaw_payments
  add constraint member_butaw_payments_amount_pesos_step_check
  check (amount_pesos >= 5 and amount_pesos % 5 = 0);

create or replace function public.admin_record_member_butaw(
  p_member_id uuid,
  p_amount_pesos integer,
  p_payment_date date default current_date,
  p_receipt_reference text default null
) returns table(yearly_butaw_total integer, membership_status text)
language plpgsql security definer set search_path = '' as $$
declare
  this_year integer := extract(year from current_date)::integer;
  payment_year integer;
  prior_year integer;
  prior_total integer;
  next_total integer;
begin
  if ((select public.current_app_role()) is distinct from 'admin'::public.app_role
      and (select public.current_app_role()) is distinct from 'task_force'::public.app_role)
     or (select public.current_account_status()) is distinct from 'approved' then
    raise exception 'Only an approved Admin or Task Force collector can record member butaw';
  end if;
  if p_amount_pesos is null or p_amount_pesos < 5 or p_amount_pesos % 5 <> 0 then
    raise exception 'Enter a butaw amount of at least PHP 5 in PHP 5 increments';
  end if;
  payment_year := extract(year from coalesce(p_payment_date, current_date))::integer;
  if payment_year <> this_year then
    raise exception 'Only current-year payments can be recorded';
  end if;

  select m.butaw_year, m.butaw_paid_amount into prior_year, prior_total
  from public.members m where m.id = p_member_id for update;
  if not found then raise exception 'Member record not found'; end if;
  if prior_year = this_year then prior_total := coalesce(prior_total, 0); else prior_total := 0; end if;
  next_total := prior_total + p_amount_pesos;

  insert into public.member_butaw_payments(member_id, amount_pesos, payment_date, receipt_reference, recorded_by)
  values (p_member_id, p_amount_pesos, coalesce(p_payment_date, current_date), nullif(trim(p_receipt_reference), ''), (select auth.uid()));

  update public.members m set butaw_year = this_year, butaw_paid_amount = next_total,
    membership_status = case when next_total >= 150 then 'active' else 'inactive' end,
    updated_at = now()
  where m.id = p_member_id;

  return query select next_total, case when next_total >= 150 then 'active' else 'inactive' end;
end;
$$;
revoke all on function public.admin_record_member_butaw(uuid, integer, date, text) from public, anon;
grant execute on function public.admin_record_member_butaw(uuid, integer, date, text) to authenticated;