-- One profile per signed-up user. Everyone starts as a resident;
-- an admin changes the role in the table editor for engineers and officials.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  email text,
  role text not null default 'resident'
    check (role in ('resident', 'engineer', 'senior', 'official')),
  area text,
  ward text,
  corporation text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- People can read their own profile. Nobody can change their own role from the app.
drop policy if exists "Users can read their own profile" on public.profiles;
create policy "Users can read their own profile"
  on public.profiles for select
  using (auth.uid() = id);

-- Copies the sign-up details into profiles when a new user is created.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, email, area, ward, corporation)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.email,
    new.raw_user_meta_data ->> 'area',
    new.raw_user_meta_data ->> 'ward',
    new.raw_user_meta_data ->> 'corporation'
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- The API role for signed-in users needs table access before the row policy applies.
grant select on public.profiles to authenticated;
