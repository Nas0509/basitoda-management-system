-- Annual butaw: PHP 5 daily rate, PHP 150 annual activation threshold.
-- Members may pay in installments or pay the PHP 150 total at once.
alter table public.members
  add column if not exists butaw_year integer,
  add column if not exists butaw_paid_amount integer not null default 0
    check (butaw_paid_amount between 0 and 150);

create table if not exists public.member_butaw_payments (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  amount_pesos integer not null check (amount_pesos between 5 and 150 and amount_pesos % 5 = 0),
  payment_date date not null default current_date,
  receipt_reference text,
  recorded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.member_butaw_payments enable row level security;
create policy "Approved admins can read member butaw payments" on public.member_butaw_payments
  for select to authenticated using (
    (select public.current_app_role()) = 'admin'
    and (select public.current_account_status()) = 'approved'
  );
grant select on public.member_butaw_payments to authenticated;
revoke insert, update, delete, truncate, references, trigger on public.member_butaw_payments from anon, authenticated;

-- Disable the previous misunderstood PHP 750 / 150-unit payment flow.
drop function if exists public.admin_record_member_payment(uuid, integer, date, text);
revoke all on public.member_payments from anon, authenticated;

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
  if (select public.current_app_role()) is distinct from 'admin'::public.app_role
     or (select public.current_account_status()) is distinct from 'approved' then
    raise exception 'Only an approved Admin can record member butaw';
  end if;
  if p_amount_pesos is null or p_amount_pesos < 5 or p_amount_pesos > 150 or p_amount_pesos % 5 <> 0 then
    raise exception 'Enter a butaw amount in PHP 5 increments, up to PHP 150';
  end if;
  payment_year := extract(year from coalesce(p_payment_date, current_date))::integer;
  if payment_year <> this_year then
    raise exception 'Only payments for the current calendar year can be recorded here';
  end if;

  select m.butaw_year, m.butaw_paid_amount into prior_year, prior_total
  from public.members m where m.id = p_member_id for update;
  if prior_year is null and prior_total is null then raise exception 'Member record not found'; end if;
  if prior_year = this_year then prior_total := coalesce(prior_total, 0); else prior_total := 0; end if;
  next_total := prior_total + p_amount_pesos;
  if next_total > 150 then raise exception 'This payment exceeds the remaining annual butaw'; end if;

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