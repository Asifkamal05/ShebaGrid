-- Lets a signed-in person set their own area (used after signing up with Google).
-- Only the three area columns can be changed, so nobody can give themselves a new role.
drop policy if exists "Users can update their own area" on public.profiles;
create policy "Users can update their own area"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

revoke update on public.profiles from authenticated;
grant update (area, ward, corporation) on public.profiles to authenticated;
