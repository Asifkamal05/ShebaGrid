-- Close two gaps found in testing.
--
-- 1. Signed-in users could still insert straight into public.tickets through the REST API,
--    which skipped the duplicate check in file_complaint (SRS DUP-4, DUP-5). The app files
--    only through file_complaint, which runs with its own rights (security definer), so the
--    direct insert permission is not needed.
-- 2. Any signed-in user, even a resident, could run escalate_overdue() (SRS SEC-4). Only the
--    pg_cron job needs it, and that runs as the database owner.
--
-- Run once in the Supabase SQL editor, after 20261220000000_escalate_once.sql. Safe to run again.

revoke insert on public.tickets from authenticated;

revoke execute on function public.escalate_overdue() from authenticated;
