-- Undo for 20261231000002_search_log.sql. Deletes every saved search.
drop function if exists public.search_log_hide();
drop table if exists public.search_log_hidden;
drop table if exists public.search_log;
