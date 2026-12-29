-- Undoes discussion_author_names.sql. Touches nothing that existed before it.
-- Without the function, the discussion rooms show "Komet Explorer" for other
-- authors (never a real name), so nothing breaks either way.
begin;
set local lock_timeout = '3s';
drop function public.discussion_author_names(uuid[]);
commit;
