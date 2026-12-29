-- Undoes arcade_generated_usernames.sql. Touches nothing that existed before it.
-- Usernames the site already gave out stay: they are ordinary usernames now,
-- and players can keep or change them as before. Undo the site code first (or
-- at the same time): without the function, the post box falls back to asking
-- the player to pick a name, so nothing breaks either way.
begin;
set local lock_timeout = '3s';
drop function public.arcade_generate_username();
drop table public.arcade_name_words;
commit;
