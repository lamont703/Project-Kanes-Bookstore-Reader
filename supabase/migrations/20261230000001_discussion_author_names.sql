-- Discussion rooms: show each author's arcade username, never their account name.
-- NOT RUN YET. Needs its own yes before it runs on production.
-- Needs 20261227000000_arcade_usernames.sql first (it is live).
-- Undo: supabase/proposed/discussion_author_names_undo.sql
--
-- arcade_players is private (a player reads only their own row), so a thread
-- can't look up the other authors' usernames by itself. This function returns
-- the username for each author id it is given, and nothing else:
--   * only to people who may read the discussions (premium members, admins),
--     plus the server's own service-role calls (the admin's View As);
--   * only for accounts that have written a discussion post, so it can't be
--     used to look up an arbitrary account's username;
--   * at most 500 ids per call.
-- Author ids are already visible to members (discussion_posts.author_id), so
-- pairing them with a public leaderboard name exposes nothing new.
--
-- Adds one function. Changes no table, policy or row.

begin;
set local lock_timeout = '3s';

create function public.discussion_author_names(p_user_ids uuid[])
returns table (user_id uuid, username text)
language sql stable security definer set search_path = '' as $$
  select p.user_id, p.username
  from public.arcade_players p
  where p.user_id = any (p_user_ids[1:500])
    -- No signed-in user means a service-role call (anon can't execute this).
    and (auth.uid() is null or public.is_premium() or public.is_admin())
    and exists (select 1 from public.discussion_posts d
                where d.author_id = p.user_id and d.deleted_at is null)
$$;

revoke all on function public.discussion_author_names(uuid[]) from public, anon;
grant execute on function public.discussion_author_names(uuid[]) to authenticated, service_role;

commit;
