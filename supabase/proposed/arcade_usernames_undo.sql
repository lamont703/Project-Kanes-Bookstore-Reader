-- Undoes arcade_usernames.sql. Deletes every username players have chosen.
-- Touches nothing that existed before it.
begin;
set local lock_timeout = '3s';
drop table public.arcade_players;
drop table public.arcade_blocked_names;
drop function public.arcade_check_username();
drop function public.arcade_plain_name(text);
commit;
