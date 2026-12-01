-- Restrict Task Force access to a small, non-sensitive member directory.
-- Admins retain full member management through the existing RLS policies.
drop policy if exists "Approved task force can read member directory" on public.members;

create or replace view public.task_force_member_directory
with (security_barrier = true) as
select id_number, first_name, last_name, area
from public.members
where (select public.current_app_role()) = 'task_force'
  and (select public.current_account_status()) = 'approved';

grant select on public.task_force_member_directory to authenticated;
revoke all on public.task_force_member_directory from anon;
