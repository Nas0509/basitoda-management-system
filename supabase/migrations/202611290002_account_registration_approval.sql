-- Account registration and Admin approval workflow.
-- Apply after 202611250001_initial_schema.sql.

alter table public.profiles
  add column account_status text not null default 'pending'
  check (account_status in ('pending', 'approved', 'rejected'));
create or replace function public.current_account_status() returns text
language sql stable security definer set search_path = '' as $$
  select account_status from public.profiles where user_id = (select auth.uid())
$$;


drop policy if exists "Admins can read all profiles" on public.profiles;
create policy "Approved admins can read all profiles" on public.profiles
  for select to authenticated using (
    (select public.current_app_role()) = 'admin'
    and (select public.current_account_status()) = 'approved'
  );

create table public.access_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null,
  requested_member_id text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
alter table public.access_requests enable row level security;


create policy "Users can read their own access request" on public.access_requests
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Approved admins can read access requests" on public.access_requests
  for select to authenticated using (
    (select public.current_app_role()) = 'admin'
    and (select public.current_account_status()) = 'approved'
  );
grant select on public.access_requests to authenticated;
revoke all on public.access_requests from anon;

-- The auth trigger creates a member-role account in pending state and an
-- Admin inbox item. Submitted name/member ID are review details only, not roles.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  assigned_role public.app_role;
  submitted_name text;
begin
  assigned_role := coalesce((new.raw_app_meta_data ->> 'role')::public.app_role, 'member');
  submitted_name := nullif(trim(new.raw_user_meta_data ->> 'full_name'), '');
  insert into public.profiles (user_id, role, account_status)
  values (new.id, assigned_role, 'pending')
  on conflict (user_id) do nothing;

  if assigned_role <> 'admin' then
    insert into public.access_requests (user_id, email, full_name, requested_member_id)
    values (
      new.id,
      coalesce(new.email, ''),
      coalesce(submitted_name, new.email, 'New BASITODA account'),
      nullif(trim(new.raw_user_meta_data ->> 'requested_member_id'), '')
    )
    on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;

-- Task Force and Member records are unavailable until the Admin approves the account.
drop policy if exists "Members can read their linked member record" on public.members;
drop policy if exists "Task force can read limited member directory" on public.members;
drop policy if exists "Admins can insert members" on public.members;
drop policy if exists "Admins can update members" on public.members;
drop policy if exists "Admins can delete members" on public.members;

create policy "Approved members can read their linked record" on public.members
  for select to authenticated using (
    auth_user_id = (select auth.uid())
    and (select public.current_account_status()) = 'approved'
  );
create policy "Approved admins can read member records" on public.members
  for select to authenticated using (
    (select public.current_app_role()) = 'admin'
    and (select public.current_account_status()) = 'approved'
  );
create policy "Approved task force can read member directory" on public.members
  for select to authenticated using (
    (select public.current_app_role()) = 'task_force'
    and (select public.current_account_status()) = 'approved'
  );
create policy "Approved admins can insert members" on public.members
  for insert to authenticated with check (
    (select public.current_app_role()) = 'admin'
    and (select public.current_account_status()) = 'approved'
  );
create policy "Approved admins can update members" on public.members
  for update to authenticated using (
    (select public.current_app_role()) = 'admin'
    and (select public.current_account_status()) = 'approved'
  ) with check (
    (select public.current_app_role()) = 'admin'
    and (select public.current_account_status()) = 'approved'
  );
create policy "Approved admins can delete members" on public.members
  for delete to authenticated using (
    (select public.current_app_role()) = 'admin'
    and (select public.current_account_status()) = 'approved'
  );

create or replace function public.admin_review_access_request(
  p_request_id uuid,
  p_role public.app_role,
  p_approve boolean
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  target_user_id uuid;
begin
  if (select public.current_app_role()) is distinct from 'admin'::public.app_role
     or (select public.current_account_status()) is distinct from 'approved' then
    raise exception 'Only an approved administrator can review access requests';
  end if;
  if p_approve and p_role not in ('member', 'task_force') then
    raise exception 'New registrations may be approved only as Member or Task Force';
  end if;

  select r.user_id into target_user_id
  from public.access_requests r
  where r.id = p_request_id and r.status = 'pending'
  for update;
  if target_user_id is null then raise exception 'Pending access request not found'; end if;

  update public.profiles
  set role = case when p_approve then p_role else role end,
      account_status = case when p_approve then 'approved' else 'rejected' end,
      updated_at = now()
  where user_id = target_user_id;

  update public.access_requests
  set status = case when p_approve then 'approved' else 'rejected' end,
      reviewed_at = now()
  where id = p_request_id;
end;
$$;
revoke all on function public.admin_review_access_request(uuid, public.app_role, boolean) from public, anon;
grant execute on function public.admin_review_access_request(uuid, public.app_role, boolean) to authenticated;





