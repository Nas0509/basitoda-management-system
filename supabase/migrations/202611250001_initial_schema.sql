-- BASITODA starter schema. Apply with Supabase SQL Editor or Supabase CLI.
-- Never expose the service_role key in this static frontend.
create extension if not exists pgcrypto;

create type public.app_role as enum ('admin', 'task_force', 'member');

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role public.app_role not null default 'member',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Role is copied from trusted app_metadata by the trigger. Users cannot set their
-- own app_metadata. Assign roles only from a trusted administrator/server process.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id, role)
  values (new.id, coalesce((new.raw_app_meta_data ->> 'role')::public.app_role, 'member'))
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create function public.current_app_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where user_id = (select auth.uid())
$$;

create table public.members (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  member_date date,
  id_number text not null unique,
  last_name text not null,
  first_name text not null,
  middle_initial text,
  license_number text,
  address text,
  contact_number text,
  area text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint members_id_number_format check (id_number ~ '^[0-9]{1,32}$'),
  constraint members_middle_initial_length check (middle_initial is null or char_length(middle_initial) <= 5)
);

comment on column public.members.id_number is 'Text preserves leading zeros; do not cast to a number.';

alter table public.profiles enable row level security;
alter table public.members enable row level security;

create policy "Users can read their own profile" on public.profiles
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Admins can read all profiles" on public.profiles
  for select to authenticated using ((select public.current_app_role()) = 'admin');
-- No client insert/update/delete policies on profiles: role assignment is privileged.

create policy "Members can read their linked member record" on public.members
  for select to authenticated using (
    auth_user_id = (select auth.uid()) or (select public.current_app_role()) = 'admin'
  );
create policy "Task force can read limited member directory" on public.members
  for select to authenticated using ((select public.current_app_role()) = 'task_force');
create policy "Admins can insert members" on public.members
  for insert to authenticated with check ((select public.current_app_role()) = 'admin');
create policy "Admins can update members" on public.members
  for update to authenticated using ((select public.current_app_role()) = 'admin')
  with check ((select public.current_app_role()) = 'admin');
create policy "Admins can delete members" on public.members
  for delete to authenticated using ((select public.current_app_role()) = 'admin');

-- API grants are constrained by RLS; authenticated role only, no anonymous reads.
grant usage on schema public to authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.members to authenticated;
revoke all on public.profiles, public.members from anon;

-- Synthetic fixture examples are in seed.example.sql; never seed actual member data.
