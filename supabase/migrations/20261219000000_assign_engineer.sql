-- Assigning a complaint to one named engineer.
--
-- Before this, an official's "Assign engineer" recorded the official as the assignee under the
-- label "Ward N engineer", so every engineer who could act on that ward saw the ticket as theirs.
-- Now the official (or a senior engineer) picks the engineer, the ticket is saved under that
-- person's account, only they are told, and only they (or a senior who takes it over after an
-- escalation) can start and finish the work.
--
-- Run once in the Supabase SQL editor, after 20261218000000_completion_photos.sql. Safe to run again.

------------------------------------------------------------------------------------------
-- 1. Show who a ticket is assigned to, by account, so the app can tell "mine" from "someone else's".
--    Same view as before with assignee_id added at the end.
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
  ) as history,
  t.photo_hash,
  t.predicted_hazard,
  t.prediction_confidence,
  t.category_overridden,
  t.assignee_id
from public.tickets t
left join public.wards w on w.id = t.ward_id;

grant select on public.complaints to authenticated;

------------------------------------------------------------------------------------------
-- 2. The engineers who may be given a ticket: role engineer, in the ticket's corporation (or
--    none set), and in the ticket's ward (or none set). Those in the ward come first.
--    Only officials and senior engineers may ask.
------------------------------------------------------------------------------------------
create or replace function public.assignable_engineers(p_ticket uuid)
returns table (id uuid, full_name text, ward text, corporation text, in_ward boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  me record;
  t record;
begin
  select p.id, p.role, p.corporation into me from public.profiles p where p.id = auth.uid();
  if me.id is null then
    raise exception 'Sign in first.' using errcode = '28000';
  end if;
  if me.role not in ('official', 'senior') then
    raise exception 'Only an executive or senior engineer can assign complaints.' using errcode = '42501';
  end if;

  select w.ward_number, w.corporation into t
    from public.tickets tk
    left join public.wards w on w.id = tk.ward_id
   where tk.id = p_ticket;
  if not found then
    raise exception 'That complaint was not found.' using errcode = 'P0002';
  end if;

  return query
    select p.id,
           coalesce(nullif(p.full_name, ''), p.email, 'Engineer'),
           p.ward,
           p.corporation,
           (p.ward is not null and p.ward = t.ward_number::text)
      from public.profiles p
     where p.role = 'engineer'
       and (p.corporation is null or t.corporation is null or p.corporation = t.corporation)
       and (p.ward is null or t.ward_number is null or p.ward = t.ward_number::text)
     order by 5 desc, 2;
end $$;

revoke all on function public.assignable_engineers(uuid) from public, anon;
grant execute on function public.assignable_engineers(uuid) to authenticated;

------------------------------------------------------------------------------------------
-- 3. Give a ticket to one engineer. Works on Open tickets, and on Assigned ones to hand them
--    to someone else before work starts. The new assignee is told by the notification trigger.
------------------------------------------------------------------------------------------
create or replace function public.assign_ticket(p_ticket uuid, p_engineer uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me record;
  t record;
  eng record;
  who text;
begin
  select p.id, p.role, p.full_name, p.corporation into me from public.profiles p where p.id = auth.uid();
  if me.id is null then
    raise exception 'Sign in first.' using errcode = '28000';
  end if;
  if me.role not in ('official', 'senior') then
    raise exception 'Only an executive or senior engineer can assign complaints.' using errcode = '42501';
  end if;

  select tk.id, tk.status, tk.assignee_id, w.ward_number, w.corporation as ward_corporation
    into t
    from public.tickets tk
    left join public.wards w on w.id = tk.ward_id
   where tk.id = p_ticket
     for update of tk;
  if not found then
    raise exception 'That complaint was not found.' using errcode = 'P0002';
  end if;
  if t.status not in ('open', 'assigned') then
    raise exception 'Work on this complaint has already started, so it cannot be reassigned.' using errcode = '42501';
  end if;
  if me.corporation is not null and me.corporation is distinct from t.ward_corporation then
    raise exception 'This complaint belongs to the other city corporation.' using errcode = '42501';
  end if;

  select p.id, p.role, p.full_name, p.email, p.ward, p.corporation into eng
    from public.profiles p where p.id = p_engineer;
  if eng.id is null or eng.role <> 'engineer' then
    raise exception 'Choose a ward engineer from the list.' using errcode = '22023';
  end if;
  if eng.corporation is not null and t.ward_corporation is not null and eng.corporation <> t.ward_corporation then
    raise exception 'That engineer works in the other city corporation.' using errcode = '22023';
  end if;
  if eng.ward is not null and t.ward_number is not null and eng.ward <> t.ward_number::text then
    raise exception 'That engineer works in another ward.' using errcode = '22023';
  end if;
  if t.status = 'assigned' and t.assignee_id = eng.id then
    return; -- Already theirs: nothing to record.
  end if;

  who := coalesce(nullif(me.full_name, ''), case me.role when 'official' then 'Executive engineer' else 'Senior engineer' end);

  update public.tickets
     set status = 'assigned',
         assignee_id = eng.id,
         assignee_name = coalesce(nullif(eng.full_name, ''), eng.email, 'Engineer')
   where id = t.id;

  insert into public.ticket_events (ticket_id, status, actor_id, actor_name)
  values (t.id, 'assigned', me.id, who);
end $$;

revoke all on function public.assign_ticket(uuid, uuid) from public, anon;
grant execute on function public.assign_ticket(uuid, uuid) to authenticated;

------------------------------------------------------------------------------------------
-- 4. advance_ticket, as in 20261218000000_completion_photos.sql, with two changes:
--    a) an official no longer takes the Open step here: they choose an engineer with assign_ticket;
--    b) once a ticket belongs to a named engineer (or senior), only that person moves it on.
--       Tickets assigned the old way (to an official, as "Ward N engineer") stay open to the ward.
------------------------------------------------------------------------------------------
create or replace function public.advance_ticket(
  p_ticket uuid,
  p_proof_photo_url text default null
)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me record;
  t record;
  allowed text[];
  nxt text;
  who text;
  v_proof text;
begin
  select id, role, full_name, ward, corporation into me from public.profiles where id = auth.uid();
  if me.id is null then
    raise exception 'Sign in first.' using errcode = '28000';
  end if;

  select tk.id, tk.status, tk.assignee_id, tk.assignee_name,
         w.ward_number, w.corporation as ward_corporation,
         (select p.role from public.profiles p where p.id = tk.assignee_id) as assignee_role
    into t
    from public.tickets tk
    left join public.wards w on w.id = tk.ward_id
   where tk.id = p_ticket
     for update of tk;
  if not found then
    raise exception 'That complaint was not found.' using errcode = 'P0002';
  end if;

  allowed := case t.status
    when 'open' then array['engineer', 'senior']
    when 'assigned' then array['engineer', 'senior']
    when 'in_progress' then array['engineer', 'senior']
    when 'escalated' then array['senior']
    when 'resolved' then array['official']
    else array[]::text[]
  end;
  if t.status = 'open' and me.role = 'official' then
    raise exception 'Choose which engineer gets this complaint.' using errcode = '42501';
  end if;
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

  -- Work given to a named engineer or senior is theirs alone.
  if t.status in ('assigned', 'in_progress')
     and t.assignee_role in ('engineer', 'senior')
     and t.assignee_id is distinct from me.id then
    raise exception 'This complaint is assigned to %.', coalesce(t.assignee_name, 'another engineer')
      using errcode = '42501';
  end if;

  nxt := case t.status
    when 'open' then 'assigned'
    when 'assigned' then 'in_progress'
    when 'escalated' then 'in_progress'
    when 'in_progress' then 'resolved'
    when 'resolved' then 'verified'
  end;

  -- Finishing the work requires a photo of the finished job.
  if nxt = 'resolved' then
    v_proof := nullif(btrim(coalesce(p_proof_photo_url, '')), '');
    if v_proof is null then
      raise exception 'A completion photo is required before a ticket can be marked resolved.'
        using errcode = '22023';
    end if;
  end if;

  -- An official acts for the ward engineer, so the post is recorded rather than a name.
  who := case
    when me.role = 'official'
      then 'Ward ' || coalesce(t.ward_number::text, '?') || ' engineer, ' || coalesce(t.ward_corporation, '')
    else coalesce(nullif(me.full_name, ''), 'Engineer')
  end;

  update public.tickets
     set status = nxt,
         proof_photo_url = case when nxt = 'resolved' then v_proof else proof_photo_url end,
         assignee_id = case when t.status = 'escalated' then me.id else coalesce(t.assignee_id, me.id) end,
         assignee_name = case when t.status = 'escalated' then who else coalesce(t.assignee_name, who) end
   where id = t.id;

  insert into public.ticket_events (ticket_id, status, actor_id, actor_name)
  values (t.id, nxt, me.id, who);
end $$;

revoke all on function public.advance_ticket(uuid, text) from public, anon;
grant execute on function public.advance_ticket(uuid, text) to authenticated;
