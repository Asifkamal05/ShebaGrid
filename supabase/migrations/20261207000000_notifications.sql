-- In-app notifications.
-- Every status change already writes a row to public.ticket_events (filing, assigning, starting
-- work, escalation by escalate_overdue, resolving, verifying). A trigger on that table turns each
-- event into one notification per person involved. The bell in the header reads its own rows and
-- listens for new ones through Supabase Realtime.
-- Run once in the Supabase SQL editor. Safe to run again.

------------------------------------------------------------------------------------------
-- 1. The table. One row per person per event. ticket_code is the public number (SG-0012), so
--    the bell can link to the complaint page. emailed_at is kept for a later email phase.
------------------------------------------------------------------------------------------
create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  ticket_id uuid references public.tickets (id) on delete cascade,
  ticket_code text not null default '',
  kind text not null
    check (kind in ('new_in_ward', 'assigned', 'in_progress', 'escalated', 'resolved', 'verified')),
  title text not null,
  body text,
  read_at timestamptz,
  emailed_at timestamptz,
  created_at timestamptz not null default now()
);

-- Columns added after a first run, so running this again brings an older table up to date.
alter table public.notifications add column if not exists ticket_code text not null default '';
alter table public.notifications add column if not exists read_at timestamptz;
alter table public.notifications add column if not exists emailed_at timestamptz;

create index if not exists notifications_user_created_idx
  on public.notifications (user_id, created_at desc);
create index if not exists notifications_unread_idx
  on public.notifications (user_id) where read_at is null;

------------------------------------------------------------------------------------------
-- 2. Access. People read their own rows and may change only read_at on them. Nobody inserts
--    or deletes through the API: rows are written by the trigger below, as the table owner.
------------------------------------------------------------------------------------------
alter table public.notifications enable row level security;

drop policy if exists "Read own notifications" on public.notifications;
create policy "Read own notifications"
  on public.notifications for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "Mark own notifications read" on public.notifications;
create policy "Mark own notifications read"
  on public.notifications for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

revoke all on public.notifications from public, anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

------------------------------------------------------------------------------------------
-- 3. Mark everything read in one call, so the bell does not send one update per row.
------------------------------------------------------------------------------------------
create or replace function public.mark_all_notifications_read()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_count integer;
begin
  if v_uid is null then
    raise exception 'Sign in first.' using errcode = '28000';
  end if;
  update public.notifications
     set read_at = now()
   where user_id = v_uid and read_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

revoke all on function public.mark_all_notifications_read() from public, anon;
grant execute on function public.mark_all_notifications_read() to authenticated;

------------------------------------------------------------------------------------------
-- 4. The trigger. Who hears about each step:
--    open        -> engineers whose profile ward equals the ticket's ward number
--    assigned    -> the reporter and the assignee
--    in_progress -> the reporter
--    escalated   -> the reporter and senior engineers of the same corporation
--    resolved    -> the reporter and officials of the same corporation
--    verified    -> the reporter
--    Nobody is told about their own action, and a person without a profile is skipped.
--    The words use only the ticket number, the category and the area: never another
--    resident's name, description or photo.
------------------------------------------------------------------------------------------
create or replace function public.notify_on_ticket_event()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  t record;
  v_code text;
  v_what text;
begin
  select tk.id, tk.reporter_id, tk.assignee_id, tk.hazard_type, tk.ticket_no,
         w.ward_number, w.corporation, w.name as area
    into t
    from public.tickets tk
    left join public.wards w on w.id = tk.ward_id
   where tk.id = new.ticket_id;
  if not found then
    return new;
  end if;

  v_code := 'SG-' || lpad(t.ticket_no::text, 4, '0');
  -- "Pothole in Mirpur-10", or just "Pothole" when the ward is unknown.
  v_what := case t.hazard_type
      when 'pothole' then 'Pothole'
      when 'waterlogging' then 'Waterlogging'
      when 'open-manhole' then 'Open manhole'
      else 'Other hazard'
    end || coalesce(' in ' || t.area, '');

  -- A notification problem must never undo the status change that caused it, so any error
  -- here is logged as a warning and the event still goes through.
  begin
  -- Everyone who should hear about this step, with their words. prio decides which message a
  -- person gets when they qualify twice (a reporter who is also the assignee gets the first).
  insert into public.notifications (user_id, ticket_id, ticket_code, kind, title, body)
  select distinct on (r.user_id)
         r.user_id, t.id, v_code,
         case new.status when 'open' then 'new_in_ward' else new.status end,
         r.title, r.body
    from (
      -- open: engineers of the ticket's ward (exact match; engineers with no ward are skipped)
      select p.id as user_id, 1 as prio,
             'New complaint ' || v_code || ' in your ward' as title,
             v_what || ' needs attention.' as body
        from public.profiles p
       where new.status = 'open'
         and p.role = 'engineer'
         and p.ward is not null
         and t.ward_number is not null
         and p.ward = t.ward_number::text

      -- the reporter hears about every later step
      union all
      select p.id, 1,
             case new.status
               when 'assigned' then v_code || ' has been assigned'
               when 'in_progress' then v_code || ' is now in progress'
               when 'escalated' then v_code || ' has been escalated'
               when 'resolved' then v_code || ' is marked resolved'
               when 'verified' then v_code || ' has been verified'
             end,
             case new.status
               when 'assigned' then 'An engineer will work on your report: ' || v_what || '.'
               when 'in_progress' then 'Work has started: ' || v_what || '.'
               when 'escalated' then 'It missed its deadline and moved to a senior engineer: ' || v_what || '.'
               when 'resolved' then 'The repair is done and waiting to be checked: ' || v_what || '.'
               when 'verified' then 'The repair was checked. Thank you for reporting: ' || v_what || '.'
             end
        from public.profiles p
       where new.status in ('assigned', 'in_progress', 'escalated', 'resolved', 'verified')
         and p.id::text = t.reporter_id

      -- assigned: the engineer it was given to
      union all
      select p.id, 2, v_code || ' is assigned to you', v_what || '.'
        from public.profiles p
       where new.status = 'assigned'
         and p.id = t.assignee_id

      -- escalated: senior engineers of the same corporation
      union all
      select p.id, 2, v_code || ' was escalated to you', v_what || ' missed its deadline.'
        from public.profiles p
       where new.status = 'escalated'
         and p.role = 'senior'
         and t.corporation is not null
         and p.corporation = t.corporation

      -- resolved: officials of the same corporation
      union all
      select p.id, 2, v_code || ' is ready to verify',
             v_what || ' was marked resolved with a completion photo.'
        from public.profiles p
       where new.status = 'resolved'
         and p.role = 'official'
         and t.corporation is not null
         and p.corporation = t.corporation
    ) r
   where r.user_id is distinct from new.actor_id
   order by r.user_id, r.prio;
  exception when others then
    raise warning 'notify_on_ticket_event skipped for ticket %: %', new.ticket_id, sqlerrm;
  end;

  return new;
end $$;

revoke all on function public.notify_on_ticket_event() from public, anon, authenticated;

drop trigger if exists ticket_events_notify on public.ticket_events;
create trigger ticket_events_notify after insert on public.ticket_events
  for each row execute function public.notify_on_ticket_event();

------------------------------------------------------------------------------------------
-- 5. Realtime: the bell receives inserts addressed to the signed-in person. Row level
--    security above still applies, so nobody receives another person's rows.
------------------------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime' and not puballtables)
     and not exists (
       select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
     ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
