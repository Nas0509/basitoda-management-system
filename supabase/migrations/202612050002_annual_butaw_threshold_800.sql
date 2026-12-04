-- The annual active-member threshold is PHP 800. Daily collections continue after this amount.
-- Recalculate current-year statuses so amounts between PHP 150 and PHP 799 are no longer active.
update public.members
set membership_status = case
  when butaw_year = extract(year from current_date)::integer
       and coalesce(butaw_paid_amount, 0) >= 800 then 'active'
  else 'inactive'
end
where membership_status is distinct from case
  when butaw_year = extract(year from current_date)::integer
       and coalesce(butaw_paid_amount, 0) >= 800 then 'active'
  else 'inactive'
end;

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
    membership_status = case when next_total >= 800 then 'active' else 'inactive' end,
    updated_at = now()
  where m.id = p_member_id;

  return query select next_total, case when next_total >= 800 then 'active' else 'inactive' end;
end;
$$;
revoke all on function public.admin_record_member_butaw(uuid, integer, date, text) from public, anon;
grant execute on function public.admin_record_member_butaw(uuid, integer, date, text) to authenticated;

create or replace function public.admin_member_analytics()
returns table(total_members bigint, active_members bigint, inactive_members bigint, current_year_collections bigint)
language plpgsql security definer set search_path = '' as $$
begin
  if (select public.current_app_role()) is distinct from 'admin'::public.app_role
     or (select public.current_account_status()) is distinct from 'approved' then
    raise exception 'Only an approved Admin can view association analytics';
  end if;
  return query select count(*)::bigint,
    count(*) filter (where m.butaw_year = extract(year from current_date)::integer and m.butaw_paid_amount >= 800)::bigint,
    count(*) filter (where m.butaw_year is distinct from extract(year from current_date)::integer or coalesce(m.butaw_paid_amount,0) < 800)::bigint,
    coalesce(sum(m.butaw_paid_amount) filter (where m.butaw_year = extract(year from current_date)::integer),0)::bigint
  from public.members m;
end;
$$;
revoke all on function public.admin_member_analytics() from public, anon;
grant execute on function public.admin_member_analytics() to authenticated;
