-- Extend the authorized Task Force directory with the fields shown on the
-- printed BASITODA membership ID. Keep the security-barrier and role checks.
create or replace view public.task_force_member_directory
with (security_barrier = true) as
select m.id_number, m.first_name, m.last_name, m.area, m.member_date, m.middle_initial,
       m.license_number, m.address, m.contact_number, m.butaw_year, m.butaw_paid_amount,
       m.membership_status, m.id as member_uuid, m.photo_path,
       m.body_number, m.member_position
from public.members m
where (select public.current_app_role()) = 'task_force'::public.app_role
  and (select public.current_account_status()) = 'approved';

grant select on public.task_force_member_directory to authenticated;
revoke all on public.task_force_member_directory from anon;
