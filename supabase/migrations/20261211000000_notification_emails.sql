-- Email for notifications.
-- The bell (20261207000000_notifications.sql) already writes one row per person per event.
-- This adds email on top: every minute a cron job calls the send-notification-emails Edge
-- Function, which claims rows that have not been emailed, sends them through Brevo and leaves
-- emailed_at set. The Brevo key lives only in the Edge Function secrets (BREVO_API_KEY).
-- Run once in the Supabase SQL editor after deploying the function. Safe to run again.

create extension if not exists pg_net;

------------------------------------------------------------------------------------------
-- 1. Claim a batch to send. Marking emailed_at first means two runs at once never send the
--    same email twice. Only rows from the last day are sent, so an old backlog is not
--    emailed in one burst, and people without an email address are skipped.
------------------------------------------------------------------------------------------
create or replace function public.claim_notification_emails(p_limit integer default 20)
returns table (
  id bigint,
  email text,
  full_name text,
  ticket_code text,
  kind text,
  title text,
  body text
)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  return query
  with picked as (
    select n.id
      from public.notifications n
      join public.profiles p on p.id = n.user_id
     where n.emailed_at is null
       and n.created_at > now() - interval '1 day'
       and coalesce(p.email, '') like '%@%'
     order by n.created_at
     limit greatest(1, least(p_limit, 50))
       for update of n skip locked
  ), marked as (
    update public.notifications n
       set emailed_at = now()
      from picked
     where n.id = picked.id
    returning n.id, n.user_id, n.ticket_code, n.kind, n.title, n.body
  )
  select m.id, p.email, p.full_name, m.ticket_code, m.kind, m.title, m.body
    from marked m
    join public.profiles p on p.id = m.user_id;
end $$;

-- Put a row back in the queue when sending failed for a reason worth retrying.
create or replace function public.release_notification_email(p_id bigint)
returns void language sql security definer set search_path = public, pg_temp as $$
  update public.notifications set emailed_at = null where id = p_id;
$$;

-- Only the Edge Function (service role) may call these.
revoke all on function public.claim_notification_emails(integer) from public, anon, authenticated;
revoke all on function public.release_notification_email(bigint) from public, anon, authenticated;
grant execute on function public.claim_notification_emails(integer) to service_role;
grant execute on function public.release_notification_email(bigint) to service_role;

------------------------------------------------------------------------------------------
-- 2. Every minute, call the function, but only when something is waiting, so the free
--    invocation quota is not spent on empty runs.
------------------------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from cron.job where jobname = 'send-notification-emails') then
    perform cron.unschedule('send-notification-emails');
  end if;
end $$;

select cron.schedule(
  'send-notification-emails',
  '* * * * *',
  $job$
  select net.http_post(
    url := 'https://nidudyyabkppgyhyvsdc.supabase.co/functions/v1/send-notification-emails',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{}'::jsonb
  )
  where exists (
    select 1
      from public.notifications n
      join public.profiles p on p.id = n.user_id
     where n.emailed_at is null
       and n.created_at > now() - interval '1 day'
       and coalesce(p.email, '') like '%@%'
  );
  $job$
);
