-- Undoes arcade_scores.sql. Deletes every posted score; keeps usernames.
begin;
set local lock_timeout = '3s';
drop function public.arcade_post_score(text, integer, integer, integer, integer, integer);
drop function public.arcade_leaderboard(text, text, integer, integer, boolean);
drop function public.arcade_run_is_possible(text, integer, integer, integer, integer, integer);
drop table public.game_scores;
commit;
