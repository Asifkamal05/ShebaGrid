-- Smart duplicate report detection.
-- Prevents a citizen from filing a second active complaint for the same problem:
--   * exact photo match, using a SHA-256 hash of the normalised (shrunk) JPEG bytes;
--   * location match, using PostGIS geography within 20 metres.
-- The check and the insert happen together in one transaction, under an advisory lock, so two
-- people submitting at the same moment cannot both create an active ticket.
-- Run once in the Supabase SQL editor. Safe to run again.

------------------------------------------------------------------------------------------
-- 1. Columns. `photo_hash` is the fingerprint of the uploaded photo. The three prediction
--    columns are the on-device AI fields the report form already sends (advisory only).
------------------------------------------------------------------------------------------
alter table public.tickets add column if not exists photo_hash text;
alter table public.tickets add column if not exists predicted_hazard text;
alter table public.tickets add column if not exists prediction_confidence double precision;
alter table public.tickets add column if not exists category_overridden boolean;

-- 2. Indexes. Duplicate checks only look at active tickets, so the indexes are partial.
create index if not exists tickets_photo_hash_active_idx
  on public.tickets (photo_hash)
  where photo_hash is not null
    and status in ('open', 'assigned', 'in_progress', 'escalated');

create index if not exists tickets_location_active_geog_idx
  on public.tickets using gist ((location::geography))
  where status in ('open', 'assigned', 'in_progress', 'escalated');

-- Keep the direct-insert allow-list in step with the new columns (the app files through the
-- RPC below, but leaving a coherent grant avoids surprises for other clients).
grant insert (
  reporter_id, title, description, language, hazard_type, urgency_score, photo_url,
  photo_hash, location, predicted_hazard, prediction_confidence, category_overridden
) on public.tickets to authenticated;

------------------------------------------------------------------------------------------
-- 3. The duplicate match. Returns only fields that are safe for any signed-in resident:
--    the public ticket number, category, status, when it was reported, how far away it is,
--    and whether this caller may open it. It never exposes another resident's description,
--    photo or identity.
------------------------------------------------------------------------------------------
create or replace function public.find_duplicate(
  p_photo_hash text default null,
  p_lng double precision default null,
  p_lat double precision default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_point geometry(Point, 4326);
  v_officer boolean := public.is_officer();
  v_photo jsonb := null;
  v_location jsonb := null;
begin
  if p_lng is not null and p_lat is not null then
    v_point := st_setsrid(st_makepoint(p_lng, p_lat), 4326);
  end if;

  -- Mechanism A: the same photograph, whatever its filename. Works at any location.
  if p_photo_hash is not null and length(p_photo_hash) > 0 then
    select jsonb_build_object(
             'ticket', 'SG-' || lpad(t.ticket_no::text, 4, '0'),
             'category', t.hazard_type,
             'status', t.status,
             'reportedAt', t.created_at,
             'distance', case when v_point is null then null
                         else round(st_distance(t.location::geography, v_point::geography)::numeric, 1) end,
             'viewable', (v_officer or t.reporter_id = v_uid::text)
           )
      into v_photo
      from public.tickets t
     where t.photo_hash = p_photo_hash
       and t.status in ('open', 'assigned', 'in_progress', 'escalated')
     order by t.created_at asc, t.id asc
     limit 1;
  end if;

  -- Mechanism B: an active report within 20 metres, nearest first.
  if v_point is not null then
    select jsonb_build_object(
             'ticket', 'SG-' || lpad(t.ticket_no::text, 4, '0'),
             'category', t.hazard_type,
             'status', t.status,
             'reportedAt', t.created_at,
             'distance', round(st_distance(t.location::geography, v_point::geography)::numeric, 1),
             'viewable', (v_officer or t.reporter_id = v_uid::text)
           )
      into v_location
      from public.tickets t
     where t.status in ('open', 'assigned', 'in_progress', 'escalated')
       and st_dwithin(t.location::geography, v_point::geography, 20)
     order by st_distance(t.location::geography, v_point::geography) asc, t.created_at asc, t.id asc
     limit 1;
  end if;

  return jsonb_build_object('photoMatch', v_photo, 'locationMatch', v_location);
end $$;

------------------------------------------------------------------------------------------
-- 4. File a complaint. The duplicate check and insert are atomic: the advisory lock
--    serialises concurrent submissions, so a second one sees the first's committed row.
--    Resolved or verified tickets are not active, so a new report after a repair is allowed
--    (this keeps the existing repeat-after-repair behaviour).
------------------------------------------------------------------------------------------
create or replace function public.file_complaint(
  p_title text,
  p_description text,
  p_language text,
  p_hazard_type text,
  p_urgency integer,
  p_photo_url text,
  p_photo_hash text,
  p_lng double precision,
  p_lat double precision,
  p_predicted_hazard text default null,
  p_prediction_confidence double precision default null,
  p_category_overridden boolean default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_point geometry(Point, 4326);
  v_matches jsonb;
  v_id uuid;
  v_no bigint;
begin
  if v_uid is null then
    raise exception 'Sign in first.' using errcode = '28000';
  end if;
  if p_lng is null or p_lat is null then
    raise exception 'A location is required to file a complaint.' using errcode = '22023';
  end if;
  if p_hazard_type not in ('pothole', 'waterlogging', 'open-manhole', 'other') then
    raise exception 'Unknown hazard type.' using errcode = '22023';
  end if;
  if p_urgency is null or p_urgency < 1 or p_urgency > 5 then
    raise exception 'Urgency must be between 1 and 5.' using errcode = '22023';
  end if;

  v_point := st_setsrid(st_makepoint(p_lng, p_lat), 4326);

  -- One lock for the whole check-and-insert. Submissions are low volume; correctness wins.
  perform pg_advisory_xact_lock(917204113);

  v_matches := public.find_duplicate(p_photo_hash, p_lng, p_lat);

  if jsonb_typeof(v_matches -> 'photoMatch') = 'object'
     or jsonb_typeof(v_matches -> 'locationMatch') = 'object' then
    return jsonb_build_object(
      'duplicate', true,
      'photoMatch', v_matches -> 'photoMatch',
      'locationMatch', v_matches -> 'locationMatch'
    );
  end if;

  insert into public.tickets (
    reporter_id, title, description, language, hazard_type, urgency_score,
    photo_url, photo_hash, location,
    predicted_hazard, prediction_confidence, category_overridden
  ) values (
    v_uid::text, p_title, p_description, p_language, p_hazard_type, p_urgency,
    p_photo_url, nullif(p_photo_hash, ''), v_point,
    p_predicted_hazard, p_prediction_confidence, p_category_overridden
  )
  returning id, ticket_no into v_id, v_no;

  return jsonb_build_object(
    'duplicate', false,
    'id', v_id,
    'ticket', 'SG-' || lpad(v_no::text, 4, '0')
  );
end $$;

------------------------------------------------------------------------------------------
-- 5. Permissions: signed-in people only. The service-role key never reaches the browser.
------------------------------------------------------------------------------------------
revoke all on function public.find_duplicate(text, double precision, double precision)
  from public, anon;
revoke all on function public.file_complaint(
  text, text, text, text, integer, text, text, double precision, double precision,
  text, double precision, boolean
) from public, anon;

grant execute on function public.find_duplicate(text, double precision, double precision)
  to authenticated;
grant execute on function public.file_complaint(
  text, text, text, text, integer, text, text, double precision, double precision,
  text, double precision, boolean
) to authenticated;

------------------------------------------------------------------------------------------
-- 6. The flat row the app reads. The view is dropped and rebuilt so its column order does not
--    matter (an earlier database may already carry some of these columns). Nothing else in the
--    schema depends on the view; the app reads it by name.
------------------------------------------------------------------------------------------
drop view if exists public.complaints;
create view public.complaints with (security_invoker = true) as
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
  t.category_overridden
from public.tickets t
left join public.wards w on w.id = t.ward_id;

grant select on public.complaints to authenticated;
