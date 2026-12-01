-- Approved Member registrations become masterlist rows and are linked to their auth account.
-- A Member ID is optional during signup; Admin can fill it in later from the masterlist.
alter table public.members alter column id_number drop not null;

create or replace function public.sync_approved_registration_to_member(p_request_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  request_row public.access_requests%rowtype;
  app jsonb;
  member_number text;
  first_value text;
  last_value text;
  middle_value text;
  existing_id uuid;
  existing_auth_user_id uuid;
begin
  select r.* into request_row from public.access_requests r where r.id = p_request_id;
  if not found or request_row.status <> 'approved' then return; end if;
  if not exists (
    select 1 from public.profiles p
    where p.user_id = request_row.user_id and p.role = 'member'::public.app_role and p.account_status = 'approved'
  ) then return; end if;

  app := coalesce(request_row.application_data, '{}'::jsonb);
  member_number := coalesce(nullif(trim(app ->> 'member_id'), ''), nullif(trim(request_row.requested_member_id), ''));
  if member_number !~ '^[0-9]{1,32}$' then member_number := null; end if;
  first_value := coalesce(nullif(trim(app ->> 'first_name'), ''), nullif(split_part(trim(request_row.full_name), ' ', 1), ''), '');
  last_value := coalesce(nullif(trim(app ->> 'last_name'), ''), nullif(trim(request_row.full_name), ''), '');
  middle_value := left(nullif(trim(app ->> 'middle_name'), ''), 5);

  update public.members m set
    member_date = coalesce(m.member_date, current_date),
    id_number = coalesce(member_number, m.id_number),
    last_name = coalesce(nullif(last_value, ''), m.last_name),
    first_name = coalesce(nullif(first_value, ''), m.first_name),
    middle_initial = coalesce(middle_value, m.middle_initial),
    license_number = coalesce(nullif(trim(app ->> 'license_number'), ''), m.license_number),
    address = coalesce(nullif(trim(app ->> 'current_address'), ''), m.address),
    contact_number = coalesce(nullif(trim(app ->> 'contact_number'), ''), m.contact_number),
    area = coalesce(nullif(trim(app ->> 'area'), ''), m.area),
    updated_at = now()
  where m.auth_user_id = request_row.user_id
  returning m.id into existing_id;

  if existing_id is not null then return; end if;

  if member_number is not null then
    select m.id, m.auth_user_id into existing_id, existing_auth_user_id
    from public.members m where m.id_number = member_number for update;
    if found then
      if existing_auth_user_id is not null then
        raise exception 'This Member ID is already linked to another account. Check the Member ID before approving.';
      end if;
      update public.members m set
        auth_user_id = request_row.user_id,
        member_date = coalesce(m.member_date, current_date),
        last_name = coalesce(nullif(last_value, ''), m.last_name),
        first_name = coalesce(nullif(first_value, ''), m.first_name),
        middle_initial = coalesce(middle_value, m.middle_initial),
        license_number = coalesce(nullif(trim(app ->> 'license_number'), ''), m.license_number),
        address = coalesce(nullif(trim(app ->> 'current_address'), ''), m.address),
        contact_number = coalesce(nullif(trim(app ->> 'contact_number'), ''), m.contact_number),
        area = coalesce(nullif(trim(app ->> 'area'), ''), m.area),
        updated_at = now()
      where m.id = existing_id;
      return;
    end if;
  end if;

  insert into public.members (
    auth_user_id, member_date, id_number, last_name, first_name, middle_initial,
    license_number, address, contact_number, area
  ) values (
    request_row.user_id, current_date, member_number, last_value, first_value, middle_value,
    nullif(trim(app ->> 'license_number'), ''), nullif(trim(app ->> 'current_address'), ''),
    nullif(trim(app ->> 'contact_number'), ''), nullif(trim(app ->> 'area'), '')
  );
end;
$$;
revoke all on function public.sync_approved_registration_to_member(uuid) from public, anon, authenticated;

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
      reviewed_at = now(),
      decision_email_status = 'not_sent',
      decision_email_started_at = null,
      decision_email_sent_at = null,
      decision_email_error = null
  where id = p_request_id;

  if p_approve and p_role = 'member' then
    perform public.sync_approved_registration_to_member(p_request_id);
  end if;
end;
$$;
revoke all on function public.admin_review_access_request(uuid, public.app_role, boolean) from public, anon;
grant execute on function public.admin_review_access_request(uuid, public.app_role, boolean) to authenticated;

-- Backfill already approved Member requests so existing approvals appear too.
do $$
declare
  request_id uuid;
begin
  for request_id in
    select r.id from public.access_requests r
    join public.profiles p on p.user_id = r.user_id
    where r.status = 'approved' and p.role = 'member'::public.app_role and p.account_status = 'approved'
  loop
    perform public.sync_approved_registration_to_member(request_id);
  end loop;
end;
$$;