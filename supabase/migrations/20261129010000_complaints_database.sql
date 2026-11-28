-- Shebagrid complaints database.
-- Brings the tickets the app files into line with the whole workflow: wards matched from the
-- location, a readable ticket number, status history, rules for who may move a ticket on,
-- escalation of late tickets, access by role, and a bucket for photos.
-- Run once in the Supabase SQL editor. Safe to run again.

------------------------------------------------------------------------------------------
-- 1. Wards. Centres match the app's zones; ward numbers are placeholders, as in the app.
------------------------------------------------------------------------------------------
alter table public.wards add column if not exists slug text;
alter table public.wards add column if not exists centre geometry(Point, 4326);
create unique index if not exists wards_slug_key on public.wards (slug);

insert into public.wards (ward_number, corporation, name, slug, centre) values
  (1, 'DNCC', 'Uttara Sector 7', 'uttara-7', st_setsrid(st_makepoint(90.3795, 23.8759), 4326)),
  (2, 'DNCC', 'Mirpur-10', 'mirpur-10', st_setsrid(st_makepoint(90.3687, 23.8069), 4326)),
  (3, 'DNCC', 'Pallabi', 'pallabi', st_setsrid(st_makepoint(90.3639, 23.8286), 4326)),
  (17, 'DNCC', 'Khilkhet', 'khilkhet', st_setsrid(st_makepoint(90.42, 23.8296), 4326)),
  (18, 'DNCC', 'Banani', 'banani', st_setsrid(st_makepoint(90.4066, 23.7937), 4326)),
  (19, 'DNCC', 'Gulshan-2', 'gulshan-2', st_setsrid(st_makepoint(90.4143, 23.7948), 4326)),
  (20, 'DNCC', 'Mohakhali', 'mohakhali', st_setsrid(st_makepoint(90.4045, 23.7776), 4326)),
  (21, 'DNCC', 'Badda', 'badda', st_setsrid(st_makepoint(90.4258, 23.7806), 4326)),
  (25, 'DNCC', 'Tejgaon', 'tejgaon', st_setsrid(st_makepoint(90.3925, 23.764), 4326)),
  (28, 'DNCC', 'Agargaon', 'agargaon', st_setsrid(st_makepoint(90.3794, 23.7774), 4326)),
  (10, 'DSCC', 'Motijheel', 'motijheel', st_setsrid(st_makepoint(90.4172, 23.733), 4326)),
  (12, 'DSCC', 'Shahbagh', 'shahbagh', st_setsrid(st_makepoint(90.3958, 23.7388), 4326)),
  (13, 'DSCC', 'Eskaton', 'eskaton', st_setsrid(st_makepoint(90.4018, 23.7455), 4326)),
  (14, 'DSCC', 'Dhanmondi 27', 'dhanmondi-27', st_setsrid(st_makepoint(90.3742, 23.7561), 4326)),
  (15, 'DSCC', 'New Market', 'new-market', st_setsrid(st_makepoint(90.385, 23.7333), 4326)),
  (22, 'DSCC', 'Lalbagh', 'lalbagh', st_setsrid(st_makepoint(90.388, 23.7189), 4326)),
  (24, 'DSCC', 'Khilgaon', 'khilgaon', st_setsrid(st_makepoint(90.4297, 23.7508), 4326)),
  (27, 'DSCC', 'Gulistan', 'gulistan', st_setsrid(st_makepoint(90.4126, 23.7233), 4326)),
  (29, 'DSCC', 'Jatrabari', 'jatrabari', st_setsrid(st_makepoint(90.4344, 23.7104), 4326)),
  (35, 'DSCC', 'Wari', 'wari', st_setsrid(st_makepoint(90.4193, 23.7176), 4326))
on conflict (ward_number) do update
  set corporation = excluded.corporation, name = excluded.name,
      slug = excluded.slug, centre = excluded.centre;

------------------------------------------------------------------------------------------
-- 2. Tickets: the columns the workflow needs.
------------------------------------------------------------------------------------------
create sequence if not exists public.ticket_no_seq;

alter table public.tickets add column if not exists ticket_no bigint;
alter table public.tickets add column if not exists assignee_id uuid references public.profiles (id) on delete set null;
alter table public.tickets add column if not exists assignee_name text;
alter table public.tickets add column if not exists repeat_after_repair boolean not null default false;

-- Number the tickets that already exist, oldest first, then continue from there.
update public.tickets t
   set ticket_no = n.rn
  from (select id, row_number() over (order by created_at, id) as rn from public.tickets) n
 where t.id = n.id and t.ticket_no is null;

select setval('public.ticket_no_seq', coalesce((select max(ticket_no) from public.tickets), 0) + 1, false);

-- No column default: the trigger in section 5 hands out the number, so filers need no access to the counter.
alter table public.tickets alter column ticket_no drop default;
alter table public.tickets alter column ticket_no set not null;
create unique index if not exists tickets_ticket_no_key on public.tickets (ticket_no);

update public.tickets set created_at = now() where created_at is null;
update public.tickets set updated_at = created_at where updated_at is null;
alter table public.tickets alter column created_at set not null;
alter table public.tickets alter column updated_at set not null;

-- Existing tickets get their ward from where they are.
update public.tickets t
   set ward_id = (select w.id from public.wards w where w.centre is not null
                  order by w.centre <-> t.location limit 1)
 where t.ward_id is null;

-- The app's six statuses (the old list had no "assigned" or "verified").
alter table public.tickets drop constraint if exists tickets_status_check;
alter table public.tickets add constraint tickets_status_check
  check (status in ('open', 'assigned', 'in_progress', 'escalated', 'resolved', 'verified'));

alter table public.tickets drop constraint if exists tickets_hazard_type_check;
alter table public.tickets add constraint tickets_hazard_type_check
  check (hazard_type in ('pothole', 'waterlogging', 'open-manhole', 'other'));
alter table public.tickets alter column hazard_type set not null;

create index if not exists tickets_status_idx on public.tickets (status);
create index if not exists tickets_reporter_idx on public.tickets (reporter_id);
create index if not exists tickets_ward_idx on public.tickets (ward_id);

------------------------------------------------------------------------------------------
-- 3. Status history: one row each time a ticket changes status.
------------------------------------------------------------------------------------------
create table if not exists public.ticket_events (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  status text not null
    check (status in ('open', 'assigned', 'in_progress', 'escalated', 'resolved', 'verified')),
  actor_id uuid references public.profiles (id) on delete set null,
  actor_name text,
  created_at timestamptz not null default now()
);
create index if not exists ticket_events_ticket_idx on public.ticket_events (ticket_id, created_at);

-- Tickets that exist already start their history at "open".
insert into public.ticket_events (ticket_id, status, actor_name, created_at)
select t.id, 'open', 'Reported', t.created_at
  from public.tickets t
 where not exists (select 1 from public.ticket_events e where e.ticket_id = t.id);

------------------------------------------------------------------------------------------
-- 4. Helpers
------------------------------------------------------------------------------------------
create or replace function public.my_role()
returns text language sql stable security definer set search_path = public, pg_temp as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.is_officer()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.my_role() in ('engineer', 'senior', 'official'), false)
$$;

-- Hours to fix a ticket, by urgency (the same table the app uses).
create or replace function public.sla_hours(urgency integer)
returns integer language sql immutable set search_path = public, pg_temp as $$
  select case urgency when 5 then 24 when 4 then 48 when 3 then 72 when 2 then 120 else 168 end
$$;

------------------------------------------------------------------------------------------
-- 5. A new ticket: the database fills in everything the filer should not decide.
------------------------------------------------------------------------------------------
create or replace function public.prepare_ticket()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.ticket_no := nextval('public.ticket_no_seq');
  new.status := 'open';
  new.assignee_id := null;
  new.assignee_name := null;
  new.proof_photo_url := null;
  new.created_at := now();
  new.updated_at := now();
  new.sla_deadline := now() + make_interval(hours => public.sla_hours(new.urgency_score));

  -- The ward is the nearest ward centre.
  select w.id into new.ward_id
    from public.wards w
   where w.centre is not null
   order by w.centre <-> new.location
   limit 1;

  -- The same spot was reported again after a repair was marked done (within 30 m).
  new.repeat_after_repair := exists (
    select 1 from public.tickets t
     where t.status in ('resolved', 'verified')
       and st_dwithin(t.location::geography, new.location::geography, 30)
  );
  return new;
end $$;

drop trigger if exists tickets_prepare on public.tickets;
create trigger tickets_prepare before insert on public.tickets
  for each row execute function public.prepare_ticket();

create or replace function public.log_new_ticket()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.ticket_events (ticket_id, status, actor_id, actor_name)
  select new.id, 'open', p.id, coalesce(nullif(p.full_name, ''), 'Resident')
    from (select 1) x
    left join public.profiles p on p.id::text = new.reporter_id;
  return new;
end $$;

drop trigger if exists tickets_log_new on public.tickets;
create trigger tickets_log_new after insert on public.tickets
  for each row execute function public.log_new_ticket();

create or replace function public.touch_ticket()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists tickets_touch on public.tickets;
create trigger tickets_touch before update on public.tickets
  for each row execute function public.touch_ticket();

------------------------------------------------------------------------------------------
-- 6. Moving a ticket on. The only way to change a ticket's status.
--    Who may take each step: open -> engineer, senior, official ("assign");
--    assigned / in progress -> engineer, senior; escalated -> senior; resolved -> official.
------------------------------------------------------------------------------------------
create or replace function public.advance_ticket(p_ticket uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me record;
  t record;
  allowed text[];
  nxt text;
  who text;
begin
  select id, role, full_name, ward, corporation into me from public.profiles where id = auth.uid();
  if me.id is null then
    raise exception 'Sign in first.' using errcode = '28000';
  end if;

  select tk.id, tk.status, tk.assignee_id, tk.assignee_name,
         w.ward_number, w.corporation as ward_corporation
    into t
    from public.tickets tk
    left join public.wards w on w.id = tk.ward_id
   where tk.id = p_ticket
     for update of tk;
  if not found then
    raise exception 'That complaint was not found.' using errcode = 'P0002';
  end if;

  allowed := case t.status
    when 'open' then array['engineer', 'senior', 'official']
    when 'assigned' then array['engineer', 'senior']
    when 'in_progress' then array['engineer', 'senior']
    when 'escalated' then array['senior']
    when 'resolved' then array['official']
    else array[]::text[]
  end;
  if not (me.role = any (allowed)) then
    raise exception 'Your role cannot take this step.' using errcode = '42501';
  end if;

  -- An engineer with a ward set works only in that ward; a senior or official with a
  -- corporation set works only in that corporation. Left empty, there is no limit.
  if me.role = 'engineer' and me.ward is not null and me.ward is distinct from t.ward_number::text then
    raise exception 'This complaint belongs to another ward.' using errcode = '42501';
  end if;
  if me.role in ('senior', 'official') and me.corporation is not null
     and me.corporation is distinct from t.ward_corporation then
    raise exception 'This complaint belongs to the other city corporation.' using errcode = '42501';
  end if;

  nxt := case t.status
    when 'open' then 'assigned'
    when 'assigned' then 'in_progress'
    when 'escalated' then 'in_progress'
    when 'in_progress' then 'resolved'
    when 'resolved' then 'verified'
  end;

  -- An official acts for the ward engineer, so the post is recorded rather than a name.
  who := case
    when me.role = 'official'
      then 'Ward ' || coalesce(t.ward_number::text, '?') || ' engineer, ' || coalesce(t.ward_corporation, '')
    else coalesce(nullif(me.full_name, ''), 'Engineer')
  end;

  update public.tickets
     set status = nxt,
         assignee_id = case when t.status = 'escalated' then me.id else coalesce(t.assignee_id, me.id) end,
         assignee_name = case when t.status = 'escalated' then who else coalesce(t.assignee_name, who) end
   where id = t.id;

  insert into public.ticket_events (ticket_id, status, actor_id, actor_name)
  values (t.id, nxt, me.id, who);
end $$;

------------------------------------------------------------------------------------------
-- 7. Escalation: assigned or in-progress tickets past their deadline go to a senior engineer.
------------------------------------------------------------------------------------------
create or replace function public.escalate_overdue()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  moved integer;
begin
  with late as (
    update public.tickets
       set status = 'escalated'
     where status in ('assigned', 'in_progress') and sla_deadline < now()
    returning id, sla_deadline
  )
  insert into public.ticket_events (ticket_id, status, actor_name, created_at)
  select l.id, 'escalated', 'Missed its deadline',
         greatest(l.sla_deadline, coalesce((select max(e.created_at) from public.ticket_events e where e.ticket_id = l.id), l.sla_deadline))
    from late l;
  get diagnostics moved = row_count;
  return moved;
end $$;

revoke all on function public.advance_ticket(uuid) from public, anon;
revoke all on function public.escalate_overdue() from public, anon;
revoke all on function public.my_role() from public, anon;
revoke all on function public.is_officer() from public, anon;
grant execute on function public.advance_ticket(uuid) to authenticated;
grant execute on function public.escalate_overdue() to authenticated;
grant execute on function public.my_role() to authenticated;
grant execute on function public.is_officer() to authenticated;

------------------------------------------------------------------------------------------
-- 8. Who can see and do what.
------------------------------------------------------------------------------------------
alter table public.tickets enable row level security;
alter table public.ticket_events enable row level security;

-- The earlier rules let anyone, signed in or not, file and read every ticket.
drop policy if exists public_insert_ticket on public.tickets;
drop policy if exists public_read_ticket on public.tickets;
drop policy if exists "Signed-in users can file their own tickets" on public.tickets;
drop policy if exists "Signed-in users can read tickets" on public.tickets;
drop policy if exists "Residents file their own tickets" on public.tickets;
drop policy if exists "Read own tickets, officers read all" on public.tickets;
drop policy if exists "Read events of visible tickets" on public.ticket_events;

create policy "Residents file their own tickets"
  on public.tickets for insert to authenticated
  with check (reporter_id = auth.uid()::text);

create policy "Read own tickets, officers read all"
  on public.tickets for select to authenticated
  using (reporter_id = auth.uid()::text or public.is_officer());

create policy "Read events of visible tickets"
  on public.ticket_events for select to authenticated
  using (exists (select 1 from public.tickets t where t.id = ticket_id));

-- Table access: signed-in people read; they file with a short list of columns; nothing else.
revoke all on public.tickets from anon, authenticated;
revoke all on public.ticket_events from anon, authenticated;
revoke truncate, references, trigger on public.profiles, public.wards from anon, authenticated;
grant select on public.tickets to authenticated;
grant insert (reporter_id, title, description, language, hazard_type, urgency_score, photo_url, location)
  on public.tickets to authenticated;
grant select on public.ticket_events to authenticated;

------------------------------------------------------------------------------------------
-- 9. What the app reads: one flat row per complaint, with its history. It follows the
--    caller's access rules, so residents get their own and officers get all.
------------------------------------------------------------------------------------------
create or replace view public.complaints with (security_invoker = true) as
select
  t.id,
  'SG-' || lpad(t.ticket_no::text, 4, '0') as code,
  t.title,
  t.description,
  t.hazard_type as category,
  t.urgency_score as urgency,
  t.status,
  t.photo_url,
  t.proof_photo_url,
  st_y(t.location) as lat,
  st_x(t.location) as lng,
  t.sla_deadline as due_at,
  t.created_at as reported_at,
  t.updated_at,
  t.assignee_name as assignee,
  t.repeat_after_repair,
  t.reporter_id,
  w.slug as zone_id,
  w.name as area,
  w.corporation,
  w.ward_number as ward,
  coalesce(
    (select jsonb_agg(jsonb_build_object('status', e.status, 'at', e.created_at) order by e.created_at, e.id)
       from public.ticket_events e where e.ticket_id = t.id),
    '[]'::jsonb
  ) as history
from public.tickets t
left join public.wards w on w.id = t.ward_id;

grant select on public.complaints to authenticated;

------------------------------------------------------------------------------------------
-- 10. Photos: files in a bucket, not text inside the ticket row.
------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ticket-photos', 'ticket-photos', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Signed-in users add photos to their own folder" on storage.objects;
create policy "Signed-in users add photos to their own folder"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'ticket-photos' and (storage.foldername(name))[1] = auth.uid()::text);

------------------------------------------------------------------------------------------
-- 11. Hotspots: the earlier function skipped only "resolved"; verified tickets are closed too.
------------------------------------------------------------------------------------------
create or replace function public.get_hotspots(min_points integer default 3)
returns table (cluster_id integer, report_count bigint, avg_urgency double precision, lon double precision, lat double precision)
language sql stable set search_path = public, pg_temp as $$
  with clustered as (
    select id, location, urgency_score,
           st_clusterdbscan(location, eps := 0.0005, minpoints := min_points) over () as cid
      from public.tickets
     where status not in ('resolved', 'verified')
  )
  select cid as cluster_id,
         count(*) as report_count,
         avg(urgency_score)::double precision as avg_urgency,
         st_x(st_centroid(st_collect(location)))::double precision as lon,
         st_y(st_centroid(st_collect(location)))::double precision as lat
    from clustered
   where cid is not null
   group by cid
$$;
revoke all on function public.get_hotspots(integer) from public, anon;
grant execute on function public.get_hotspots(integer) to authenticated;

------------------------------------------------------------------------------------------
-- 12. Escalation runs by itself every minute, whether or not anyone has the site open.
------------------------------------------------------------------------------------------
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('escalate-overdue-tickets', '* * * * *', 'select public.escalate_overdue()');
