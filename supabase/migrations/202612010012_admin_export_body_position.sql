-- Add fixed body-number and association-position fields for the Admin masterlist export.
alter table public.members
  add column if not exists body_number text,
  add column if not exists member_position text;

-- Pull values already collected on approved registration sheets into the member record.
update public.members m
set body_number = coalesce(m.body_number, nullif(trim(r.application_data ->> 'sidecar_number'), '')),
    member_position = coalesce(
      m.member_position,
      nullif(trim(r.application_data ->> 'association_position'), ''),
      case r.application_data ->> 'applicant_type'
        when 'operator' then 'Operator'
        when 'driver' then 'Driver'
        when 'both' then 'Operator and Driver'
        else null
      end
    ),
    area = coalesce(m.area, nullif(trim(r.application_data ->> 'area'), ''))
from public.access_requests r
where r.user_id = m.auth_user_id;

-- Retain the chosen terminal from new registration metadata in the private review sheet.
create or replace function public.capture_registration_terminal()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  registration jsonb;
  selected_terminal text;
begin
  select coalesce(u.raw_user_meta_data -> 'registration', '{}'::jsonb)
  into registration
  from auth.users u
  where u.id = new.user_id;

  selected_terminal := nullif(trim(registration ->> 'area'), '');
  if selected_terminal in ('West', 'Central', 'East') then
    new.application_data := coalesce(new.application_data, '{}'::jsonb)
      || jsonb_build_object('area', selected_terminal);
  end if;
  return new;
end;
$$;
revoke all on function public.capture_registration_terminal() from public, anon, authenticated;
drop trigger if exists capture_registration_terminal on public.access_requests;
create trigger capture_registration_terminal
before insert on public.access_requests
for each row execute function public.capture_registration_terminal();

-- New approved registrations are synced by the existing approval routine; this trigger
-- fills fields the approval routine does not own while preserving any Admin-entered value.
create or replace function public.sync_member_export_fields()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  app jsonb;
begin
  if new.auth_user_id is null then return new; end if;

  select coalesce(r.application_data, '{}'::jsonb)
  into app
  from public.access_requests r
  where r.user_id = new.auth_user_id
  order by r.created_at desc
  limit 1;

  if app is null then return new; end if;

  new.body_number := coalesce(new.body_number, nullif(trim(app ->> 'sidecar_number'), ''));
  new.member_position := coalesce(
    new.member_position,
    nullif(trim(app ->> 'association_position'), ''),
    case app ->> 'applicant_type'
      when 'operator' then 'Operator'
      when 'driver' then 'Driver'
      when 'both' then 'Operator and Driver'
      else null
    end
  );
  return new;
end;
$$;
revoke all on function public.sync_member_export_fields() from public, anon, authenticated;
drop trigger if exists sync_member_export_fields on public.members;
create trigger sync_member_export_fields
before insert or update on public.members
for each row execute function public.sync_member_export_fields();

-- Recover terminal selections from registrations submitted before their review.
update public.access_requests r
set application_data = coalesce(r.application_data, '{}'::jsonb)
  || jsonb_build_object('area', u.raw_user_meta_data #>> '{registration,area}')
from auth.users u
where u.id = r.user_id
  and u.raw_user_meta_data #>> '{registration,area}' in ('West', 'Central', 'East')
  and not (coalesce(r.application_data, '{}'::jsonb) ? 'area');

-- Backfill body number and position for members linked to an existing application.
update public.members m
set body_number = coalesce(m.body_number, nullif(trim(r.application_data ->> 'sidecar_number'), '')),
    member_position = coalesce(
      m.member_position,
      nullif(trim(r.application_data ->> 'association_position'), ''),
      case r.application_data ->> 'applicant_type'
        when 'operator' then 'Operator'
        when 'driver' then 'Driver'
        when 'both' then 'Operator and Driver'
        else null
      end
    ),
    area = coalesce(m.area, nullif(trim(r.application_data ->> 'area'), ''))
from public.access_requests r
where r.user_id = m.auth_user_id;
