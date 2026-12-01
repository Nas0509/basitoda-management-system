-- Allow Task Force applicants while keeping account-role approval under Admin control.
-- Store the Drivers/Operators Information Sheet fields for private Admin review.
alter table public.access_requests add column if not exists application_data jsonb not null default '{}'::jsonb;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  assigned_role public.app_role;
  submitted_name text;
  registration jsonb;
begin
  assigned_role := coalesce((new.raw_app_meta_data ->> 'role')::public.app_role, 'member');
  registration := coalesce(new.raw_user_meta_data -> 'registration', '{}'::jsonb);
  if jsonb_typeof(registration) is distinct from 'object' then registration := '{}'::jsonb; end if;

  if assigned_role <> 'admin'::public.app_role and (
    nullif(trim(registration ->> 'last_name'), '') is null
    or nullif(trim(registration ->> 'first_name'), '') is null
    or nullif(trim(registration ->> 'current_address'), '') is null
    or nullif(trim(registration ->> 'contact_number'), '') is null
    or nullif(trim(registration ->> 'applicant_type'), '') is null
    or nullif(trim(registration ->> 'applicant_type'), '') not in ('operator','driver','both','task_force')
    or registration ->> 'privacy_consent' is distinct from 'true'
  ) then raise exception 'Complete the required registration fields and consent before submitting'; end if;

  submitted_name := nullif(trim(new.raw_user_meta_data ->> 'full_name'), '');
  if submitted_name is null then submitted_name := concat_ws(' ', nullif(trim(registration ->> 'first_name'), ''), nullif(trim(registration ->> 'middle_name'), ''), nullif(trim(registration ->> 'last_name'), '')); end if;
  insert into public.profiles (user_id, role, account_status) values (new.id, assigned_role, 'pending') on conflict (user_id) do nothing;

  if assigned_role <> 'admin'::public.app_role then
    insert into public.access_requests (user_id, email, full_name, requested_member_id, application_data)
    values (
      new.id, left(coalesce(new.email, ''), 255), left(coalesce(submitted_name, new.email, 'New BASITODA account'), 300),
      left(coalesce(nullif(trim(registration ->> 'member_id'), ''), nullif(trim(new.raw_user_meta_data ->> 'requested_member_id'), '')), 32),
      jsonb_build_object(
        'applicant_type', case when registration ->> 'applicant_type' in ('operator','driver','both','task_force') then registration ->> 'applicant_type' else null end,
        'last_name', left(nullif(trim(registration ->> 'last_name'), ''), 120), 'first_name', left(nullif(trim(registration ->> 'first_name'), ''), 120),
        'middle_name', left(nullif(trim(registration ->> 'middle_name'), ''), 120), 'member_id', left(nullif(trim(registration ->> 'member_id'), ''), 32),
        'age', left(nullif(trim(registration ->> 'age'), ''), 3), 'birth_date', left(nullif(trim(registration ->> 'birth_date'), ''), 10),
        'birth_place', left(nullif(trim(registration ->> 'birth_place'), ''), 180), 'precinct_number', left(nullif(trim(registration ->> 'precinct_number'), ''), 40),
        'civil_status', left(nullif(trim(registration ->> 'civil_status'), ''), 40), 'weight', left(nullif(trim(registration ->> 'weight'), ''), 30),
        'height', left(nullif(trim(registration ->> 'height'), ''), 30), 'dialect', left(nullif(trim(registration ->> 'dialect'), ''), 120),
        'education_attainment', left(nullif(trim(registration ->> 'education_attainment'), ''), 160), 'spouse_name', left(nullif(trim(registration ->> 'spouse_name'), ''), 180),
        'spouse_age', left(nullif(trim(registration ->> 'spouse_age'), ''), 3), 'siblings_children', left(nullif(trim(registration ->> 'siblings_children'), ''), 40),
        'current_address', left(nullif(trim(registration ->> 'current_address'), ''), 500), 'provincial_address', left(nullif(trim(registration ->> 'provincial_address'), ''), 500),
        'contact_number', left(nullif(trim(registration ->> 'contact_number'), ''), 40), 'employment_office', left(nullif(trim(registration ->> 'employment_office'), ''), 160),
        'employment_position', left(nullif(trim(registration ->> 'employment_position'), ''), 160), 'monthly_income', left(nullif(trim(registration ->> 'monthly_income'), ''), 60),
        'sidecar_number', left(nullif(trim(registration ->> 'sidecar_number'), ''), 80), 'motorcycle_type', left(nullif(trim(registration ->> 'motorcycle_type'), ''), 120),
        'model_year', left(nullif(trim(registration ->> 'model_year'), ''), 12), 'motor_serial_number', left(nullif(trim(registration ->> 'motor_serial_number'), ''), 120),
        'chassis_number', left(nullif(trim(registration ->> 'chassis_number'), ''), 120), 'certificate_registration_number', left(nullif(trim(registration ->> 'certificate_registration_number'), ''), 120),
        'plate_number', left(nullif(trim(registration ->> 'plate_number'), ''), 40), 'official_receipt_number', left(nullif(trim(registration ->> 'official_receipt_number'), ''), 120),
        'last_registration_date', left(nullif(trim(registration ->> 'last_registration_date'), ''), 10), 'license_type', left(nullif(trim(registration ->> 'license_type'), ''), 100),
        'license_number', left(nullif(trim(registration ->> 'license_number'), ''), 100), 'restriction_code', left(nullif(trim(registration ->> 'restriction_code'), ''), 60),
        'license_issued_renewed', left(nullif(trim(registration ->> 'license_issued_renewed'), ''), 10), 'license_expiration_date', left(nullif(trim(registration ->> 'license_expiration_date'), ''), 10),
        'privacy_consent', registration ->> 'privacy_consent' = 'true'
      )
    ) on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;
