-- Completion photo for finished work.
-- A ward engineer (or senior engineer who took over an escalated ticket) may mark a ticket
-- resolved only by submitting a photo of the finished work. The photo URL is stored on the
-- ticket and the executive engineer (official) checks it before verifying the repair.
-- Run once in the Supabase SQL editor. Safe to run again.

alter table public.tickets add column if not exists proof_photo_url text;

-- Replace the single-argument function so the old signature cannot be called without a photo.
drop function if exists public.advance_ticket(uuid);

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
