-- Undo for supabase/migrations/20261231000000_first_party_analytics.sql.
-- This deletes every recorded visit, page view and product view. Nothing else
-- in the database refers to these tables, so no other table or row changes.
-- Switch tracking off first (NEXT_PUBLIC_FIRST_PARTY_TRACKING), or /api/t will
-- log a failed write on every batch until the switch is off. The site keeps working either way.
begin;
set local lock_timeout = '3s';
drop function public.analytics_record(jsonb);
drop table public.analytics_events, public.analytics_sessions, public.analytics_visitors;
commit;
