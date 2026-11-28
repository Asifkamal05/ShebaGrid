-- Signed-in users can read tickets and file their own. The anon rules for demo accounts stay.
grant select, insert on public.tickets to authenticated;

drop policy if exists "Signed-in users can read tickets" on public.tickets;
create policy "Signed-in users can read tickets"
  on public.tickets for select to authenticated
  using (true);

drop policy if exists "Signed-in users can file their own tickets" on public.tickets;
create policy "Signed-in users can file their own tickets"
  on public.tickets for insert to authenticated
  with check (reporter_id = auth.uid()::text);

-- Wards are public reference data: anyone can read them, nobody can change them from the app.
alter table public.wards enable row level security;
grant select on public.wards to anon, authenticated;

drop policy if exists "Anyone can read wards" on public.wards;
create policy "Anyone can read wards"
  on public.wards for select to anon, authenticated
  using (true);

-- Give users who signed up before the profiles table existed a profile too.
insert into public.profiles (id, full_name, email, area, ward, corporation)
select id,
       raw_user_meta_data ->> 'full_name',
       email,
       raw_user_meta_data ->> 'area',
       raw_user_meta_data ->> 'ward',
       raw_user_meta_data ->> 'corporation'
from auth.users
on conflict (id) do nothing;
