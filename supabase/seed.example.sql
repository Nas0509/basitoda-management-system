-- Optional synthetic demo records only. Apply after migration in a test project.
-- Do not import or copy real member data into a public demo environment.
insert into public.members
  (id_number, last_name, first_name, middle_initial, license_number, address, contact_number, area)
values
  ('000001', 'SAMPLE', 'JUAN', 'D', 'LIC-DEMO-001', 'Demo Area 1', '09XX-XXX-0001', 'North');
