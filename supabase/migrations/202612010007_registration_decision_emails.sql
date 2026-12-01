-- Track and safely claim registration decision email notifications.
alter table public.access_requests
  add column if not exists decision_email_status text not null default 'not_applicable'
    check (decision_email_status in ('not_applicable','not_sent','sending','sent','failed')),
  add column if not exists decision_email_started_at timestamptz,
  add column if not exists decision_email_sent_at timestamptz,
  add column if not exists decision_email_error text;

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
end;
$$;
revoke all on function public.admin_review_access_request(uuid, public.app_role, boolean) from public, anon;
grant execute on function public.admin_review_access_request(uuid, public.app_role, boolean) to authenticated;

-- Only the Edge Function service role can claim a decision email after verifying
-- the caller's signed-in Admin identity. A short lease permits retry after a crash.
create or replace function public.claim_registration_decision_email(
  p_request_id uuid,
  p_admin_user_id uuid
) returns table(email text, full_name text, decision text, assigned_role text)
language plpgsql security definer set search_path = '' as $$
declare
  request_row public.access_requests%rowtype;
  target_role public.app_role;
begin
  if not exists (
    select 1 from public.profiles p
    where p.user_id = p_admin_user_id
      and p.role = 'admin'::public.app_role
      and p.account_status = 'approved'
  ) then
    raise exception 'An approved administrator must request this email';
  end if;

  select r.* into request_row
  from public.access_requests r
  where r.id = p_request_id
  for update;
  if not found then raise exception 'Registration request not found'; end if;
  if request_row.status not in ('approved','rejected') then raise exception 'Registration request has not been reviewed'; end if;
  if request_row.decision_email_status = 'sent' then return; end if;
  if request_row.decision_email_status = 'sending'
     and request_row.decision_email_started_at > now() - interval '10 minutes' then return; end if;

  select p.role into target_role from public.profiles p where p.user_id = request_row.user_id;
  update public.access_requests r
  set decision_email_status = 'sending', decision_email_started_at = now(), decision_email_error = null
  where r.id = p_request_id;

  return query select request_row.email, request_row.full_name, request_row.status, target_role::text;
end;
$$;
revoke all on function public.claim_registration_decision_email(uuid, uuid) from public, anon, authenticated;
grant execute on function public.claim_registration_decision_email(uuid, uuid) to service_role;