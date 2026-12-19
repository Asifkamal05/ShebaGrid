-- Escalate a ticket only once.
--
-- When a senior engineer took over an escalated ticket it became "in_progress", but its deadline
-- was still in the past, so the pg_cron job escalated it again within a minute. Now a ticket that
-- already has an "escalated" event is not escalated again: the senior engineer who took it over
-- keeps it until the work is done.
--
-- Run once in the Supabase SQL editor, after 20261219000000_assign_engineer.sql. Safe to run again.

create or replace function public.escalate_overdue()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  moved integer;
begin
  with late as (
    update public.tickets t
       set status = 'escalated'
     where t.status in ('assigned', 'in_progress')
       and t.sla_deadline < now()
       and not exists (
         select 1 from public.ticket_events e
          where e.ticket_id = t.id and e.status = 'escalated'
       )
    returning t.id, t.sla_deadline
  )
  insert into public.ticket_events (ticket_id, status, actor_name, created_at)
  select l.id, 'escalated', 'Missed its deadline',
         greatest(l.sla_deadline, coalesce((select max(e.created_at) from public.ticket_events e where e.ticket_id = l.id), l.sla_deadline))
    from late l;
  get diagnostics moved = row_count;
  return moved;
end $$;
