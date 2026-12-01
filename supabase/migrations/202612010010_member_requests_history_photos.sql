-- BASITODA role workflows: audit trail, member change requests, photos, collections, analytics.

alter table public.members add column if not exists photo_path text;

create table if not exists public.member_record_history (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null,
  action text not null check (action in ('updated','deleted')),
  old_data jsonb,
  new_data jsonb,
  changed_by uuid,
  changed_at timestamptz not null default now()
);
alter table public.member_record_history enable row level security;
drop policy if exists "Approved admins can read member record history" on public.member_record_history;
create policy "Approved admins can read member record history" on public.member_record_history
  for select to authenticated using (
    (select public.current_app_role()) = 'admin'::public.app_role
    and (select public.current_account_status()) = 'approved'
  );
grant select on public.member_record_history to authenticated;
revoke insert, update, delete, truncate, references, trigger on public.member_record_history from anon, authenticated;

create or replace function public.capture_member_record_history()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.member_record_history(member_id, action, old_data, new_data, changed_by)
  values (old.id, case when tg_op = 'DELETE' then 'deleted' else 'updated' end,
    to_jsonb(old), case when tg_op = 'UPDATE' then to_jsonb(new) else null end, (select auth.uid()));
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
drop trigger if exists members_capture_history on public.members;
create trigger members_capture_history before update or delete on public.members
for each row execute function public.capture_member_record_history();
drop policy if exists "Approved admins can delete members" on public.members;
revoke delete on public.members from authenticated;

create table if not exists public.member_change_requests (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id),
  user_id uuid not null references auth.users(id),
  proposed_changes jsonb not null check (
    jsonb_typeof(proposed_changes) = 'object'
    and proposed_changes <> '{}'::jsonb
    and proposed_changes - array['first_name','last_name','middle_initial','license_number','address','contact_number','area'] = '{}'::jsonb
  ),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  review_note text,
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id)
);
alter table public.member_change_requests enable row level security;
create policy "Members can read their own change requests" on public.member_change_requests
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Approved admins can read change requests" on public.member_change_requests
  for select to authenticated using (
    (select public.current_app_role()) = 'admin'::public.app_role
    and (select public.current_account_status()) = 'approved'
  );
create policy "Approved members can submit own change requests" on public.member_change_requests
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.members m where m.id = member_id and m.auth_user_id = (select auth.uid()))
    and (select public.current_app_role()) = 'member'::public.app_role
    and (select public.current_account_status()) = 'approved'
  );
grant select, insert on public.member_change_requests to authenticated;
revoke update, delete, truncate, references, trigger on public.member_change_requests from anon, authenticated;

create or replace function public.admin_review_member_change_request(
  p_request_id uuid,
  p_approve boolean,
  p_review_note text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  request_row public.member_change_requests%rowtype;
begin
  if (select public.current_app_role()) is distinct from 'admin'::public.app_role
     or (select public.current_account_status()) is distinct from 'approved' then
    raise exception 'Only an approved Admin can review member changes';
  end if;
  select r.* into request_row from public.member_change_requests r
  where r.id = p_request_id and r.status = 'pending' for update;
  if not found then raise exception 'Pending member change request not found'; end if;
  if p_approve then
    update public.members m set
      first_name = coalesce(nullif(trim(request_row.proposed_changes ->> 'first_name'), ''), m.first_name),
      last_name = coalesce(nullif(trim(request_row.proposed_changes ->> 'last_name'), ''), m.last_name),
      middle_initial = case when request_row.proposed_changes ? 'middle_initial' then nullif(left(trim(request_row.proposed_changes ->> 'middle_initial'), 5), '') else m.middle_initial end,
      license_number = case when request_row.proposed_changes ? 'license_number' then nullif(trim(request_row.proposed_changes ->> 'license_number'), '') else m.license_number end,
      address = case when request_row.proposed_changes ? 'address' then nullif(trim(request_row.proposed_changes ->> 'address'), '') else m.address end,
      contact_number = case when request_row.proposed_changes ? 'contact_number' then nullif(trim(request_row.proposed_changes ->> 'contact_number'), '') else m.contact_number end,
      area = case when request_row.proposed_changes ? 'area' then nullif(trim(request_row.proposed_changes ->> 'area'), '') else m.area end,
      updated_at = now()
    where m.id = request_row.member_id and m.auth_user_id = request_row.user_id;
    if not found then raise exception 'The member record is no longer linked to this account'; end if;
  end if;
  update public.member_change_requests set
    status = case when p_approve then 'approved' else 'rejected' end,
    review_note = nullif(left(trim(coalesce(p_review_note, '')), 500), ''),
    reviewed_at = now(), reviewed_by = (select auth.uid())
  where id = p_request_id;
end;
$$;
revoke all on function public.admin_review_member_change_request(uuid, boolean, text) from public, anon;
grant execute on function public.admin_review_member_change_request(uuid, boolean, text) to authenticated;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('member-photos', 'member-photos', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];
drop policy if exists "Member photo access for BASITODA roles" on storage.objects;
drop policy if exists "Members upload own profile photo" on storage.objects;
drop policy if exists "Members replace own profile photo" on storage.objects;
drop policy if exists "Members delete own profile photo" on storage.objects;
create policy "Member photo access for BASITODA roles" on storage.objects
  for select to authenticated using (
    bucket_id = 'member-photos' and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or ((select public.current_app_role()) = 'admin'::public.app_role and (select public.current_account_status()) = 'approved')
      or ((select public.current_app_role()) = 'task_force'::public.app_role and (select public.current_account_status()) = 'approved')
    )
  );
create policy "Members upload own profile photo" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'member-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.current_app_role()) = 'member'::public.app_role
    and (select public.current_account_status()) = 'approved'
  );
create policy "Members replace own profile photo" on storage.objects
  for update to authenticated using (bucket_id = 'member-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'member-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Members delete own profile photo" on storage.objects
  for delete to authenticated using (bucket_id = 'member-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

create or replace function public.set_my_member_photo(p_photo_path text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select public.current_app_role()) is distinct from 'member'::public.app_role
     or (select public.current_account_status()) is distinct from 'approved' then
    raise exception 'Only an approved Member can update their profile picture';
  end if;
  if p_photo_path !~ ('^' || (select auth.uid())::text || '/profile\.(jpg|jpeg|png|webp)$') then
    raise exception 'Invalid profile picture path';
  end if;
  update public.members set photo_path = p_photo_path, updated_at = now() where auth_user_id = (select auth.uid());
  if not found then raise exception 'Linked member record not found'; end if;
end;
$$;
revoke all on function public.set_my_member_photo(text) from public, anon;
grant execute on function public.set_my_member_photo(text) to authenticated;

drop policy if exists "Members can read own butaw payments" on public.member_butaw_payments;
create policy "Members can read own butaw payments" on public.member_butaw_payments
  for select to authenticated using (
    exists (select 1 from public.members m where m.id = member_id and m.auth_user_id = (select auth.uid()))
  );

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
  if (select public.current_app_role()) not in ('admin'::public.app_role, 'task_force'::public.app_role)
     or (select public.current_account_status()) is distinct from 'approved' then
    raise exception 'Only an approved Admin or Task Force collector can record butaw';
  end if;
  if p_amount_pesos is null or p_amount_pesos < 5 or p_amount_pesos > 150 or p_amount_pesos % 5 <> 0 then
    raise exception 'Enter a butaw amount in PHP 5 increments, up to PHP 150';
  end if;
  payment_year := extract(year from coalesce(p_payment_date, current_date))::integer;
  if payment_year <> this_year then raise exception 'Only current-year payments can be recorded'; end if;
  select m.butaw_year, m.butaw_paid_amount into prior_year, prior_total
  from public.members m where m.id = p_member_id for update;
  if not found then raise exception 'Member record not found'; end if;
  if prior_year = this_year then prior_total := coalesce(prior_total, 0); else prior_total := 0; end if;
  next_total := prior_total + p_amount_pesos;
  if next_total > 150 then raise exception 'This payment exceeds the remaining annual butaw'; end if;
  insert into public.member_butaw_payments(member_id, amount_pesos, payment_date, receipt_reference, recorded_by)
  values (p_member_id, p_amount_pesos, coalesce(p_payment_date, current_date), nullif(trim(p_receipt_reference), ''), (select auth.uid()));
  update public.members m set butaw_year = this_year, butaw_paid_amount = next_total,
    membership_status = case when next_total >= 150 then 'active' else 'inactive' end, updated_at = now()
  where m.id = p_member_id;
  return query select next_total, case when next_total >= 150 then 'active' else 'inactive' end;
end;
$$;
revoke all on function public.admin_record_member_butaw(uuid, integer, date, text) from public, anon;
grant execute on function public.admin_record_member_butaw(uuid, integer, date, text) to authenticated;

create or replace view public.task_force_member_directory
with (security_barrier = true) as
select m.id_number, m.first_name, m.last_name, m.area, m.member_date, m.middle_initial,
       m.license_number, m.address, m.contact_number, m.butaw_year, m.butaw_paid_amount,
       m.membership_status, m.id as member_uuid, m.photo_path
from public.members m
where (select public.current_app_role()) = 'task_force'::public.app_role
  and (select public.current_account_status()) = 'approved';
grant select on public.task_force_member_directory to authenticated;
revoke all on public.task_force_member_directory from anon;

create or replace function public.admin_member_analytics()
returns table(total_members bigint, active_members bigint, inactive_members bigint, current_year_collections bigint)
language plpgsql security definer set search_path = '' as $$
begin
  if (select public.current_app_role()) is distinct from 'admin'::public.app_role
     or (select public.current_account_status()) is distinct from 'approved' then
    raise exception 'Only an approved Admin can view association analytics';
  end if;
  return query select count(*)::bigint,
    count(*) filter (where m.butaw_year = extract(year from current_date)::integer and m.butaw_paid_amount >= 150)::bigint,
    count(*) filter (where m.butaw_year is distinct from extract(year from current_date)::integer or coalesce(m.butaw_paid_amount,0) < 150)::bigint,
    coalesce(sum(m.butaw_paid_amount) filter (where m.butaw_year = extract(year from current_date)::integer),0)::bigint
  from public.members m;
end;
$$;
revoke all on function public.admin_member_analytics() from public, anon;
grant execute on function public.admin_member_analytics() to authenticated;
