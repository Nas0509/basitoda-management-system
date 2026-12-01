-- Task Force scan lookup: read-only approved member details by the ID printed in the QR.
create or replace view public.task_force_member_directory
with (security_barrier = true) as
select
  m.id_number,
  m.first_name,
  m.last_name,
  m.area,
  m.member_date,
  m.middle_initial,
  m.license_number,
  m.address,
  m.contact_number,
  m.butaw_year,
  m.butaw_paid_amount,
  m.membership_status
from public.members m
where (select public.current_app_role()) = 'task_force'::public.app_role
  and (select public.current_account_status()) = 'approved';

grant select on public.task_force_member_directory to authenticated;
revoke all on public.task_force_member_directory from anon;