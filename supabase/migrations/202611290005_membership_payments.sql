-- Membership activity is earned by 150 five-peso units (PHP 750 total).
-- All collection entries are recorded through the checked RPC below.
alter table public.members
  add column if not exists paid_units integer not null default 0 check (paid_units >= 0),
  add column if not exists membership_status text not null default 'inactive'
    check (membership_status in ('inactive','active'));

create table if not exists public.member_payments (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  payment_units integer not null check (payment_units between 1 and 150),
  amount_pesos integer generated always as (payment_units * 5) stored,
  payment_date date not null default current_date,
  receipt_reference text,
  recorded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.member_payments enable row level security;
create policy "Approved admins can read member payments" on public.member_payments
  for select to authenticated using (
    (select public.current_app_role()) = 'admin'
    and (select public.current_account_status()) = 'approved'
  );
grant select on public.member_payments to authenticated;
revoke insert, update, delete, truncate, references, trigger on public.member_payments from anon, authenticated;

create or replace function public.admin_record_member_payment(
  p_member_id uuid,
  p_payment_units integer,
  p_payment_date date default current_date,
  p_receipt_reference text default null
) returns table(new_paid_units integer, new_membership_status text)
language plpgsql security definer set search_path = '' as $$
declare
  current_units integer;
begin
  if (select public.current_app_role()) is distinct from 'admin'::public.app_role
     or (select public.current_account_status()) is distinct from 'approved' then
    raise exception 'Only an approved Admin can record member payments';
  end if;
  if p_payment_units is null or p_payment_units < 1 or p_payment_units > 150 then
    raise exception 'Enter between 1 and 150 five-peso payment units';
  end if;

  select m.paid_units into current_units
  from public.members m where m.id = p_member_id for update;
  if current_units is null then raise exception 'Member record not found'; end if;
  if current_units + p_payment_units > 150 then
    raise exception 'This entry exceeds the remaining payment units';
  end if;

  insert into public.member_payments(member_id, payment_units, payment_date, receipt_reference, recorded_by)
  values (p_member_id, p_payment_units, coalesce(p_payment_date, current_date), nullif(trim(p_receipt_reference), ''), (select auth.uid()));

  current_units := current_units + p_payment_units;
  update public.members m set paid_units = current_units,
    membership_status = case when current_units >= 150 then 'active' else 'inactive' end,
    updated_at = now()
  where m.id = p_member_id;

  return query select current_units, case when current_units >= 150 then 'active' else 'inactive' end;
end;
$$;
revoke all on function public.admin_record_member_payment(uuid, integer, date, text) from public, anon;
grant execute on function public.admin_record_member_payment(uuid, integer, date, text) to authenticated;