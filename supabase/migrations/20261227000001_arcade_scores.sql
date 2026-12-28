-- Komet Arcade scores and leaderboards. Run on production 2026-12-27.
-- Needs 20261227000000_arcade_usernames.sql first. Undo: supabase/proposed/arcade_scores_undo.sql
-- Adds one table and three functions. Changes nothing that already exists.

begin;
set local lock_timeout = '3s';

create table public.game_scores (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.arcade_players(user_id) on delete cascade,
  game       text not null check (game in ('snaked-out', 'solitaire', 'keys-to-bricks')),
  score      integer not null check (score >= 0),
  seconds    integer not null check (seconds > 0),
  moves      integer,   -- Solitaire: moves. Keys to Bricks: lines cleared.
  level      integer,
  draw_count smallint check ((game = 'solitaire') = (draw_count is not null) and draw_count in (1, 3)),
  hidden     boolean not null default false,
  created_at timestamptz not null default now()
);
create index game_scores_board on public.game_scores (game, draw_count, created_at);
create index game_scores_player on public.game_scores (user_id, created_at);

alter table public.game_scores enable row level security;
-- Players never touch the table: they post and read through the functions below.
revoke all on public.game_scores from anon, authenticated;
grant select, delete on public.game_scores to authenticated;
grant update (hidden) on public.game_scores to authenticated;
create policy "admin manages scores" on public.game_scores for all to authenticated
  using (is_admin()) with check (is_admin());

-- Could the game's own rules produce this run? Limits come from the engines in
-- components/games/*/engine.ts; change them together. This stops nonsense, not
-- a careful cheat: scores are worked out in the browser.
create function public.arcade_run_is_possible(
  p_game text, p_score integer, p_seconds integer, p_moves integer, p_level integer, p_draw integer
) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_score between 0 and 100000000 and p_seconds between 1 and 86400 and case p_game
    -- 8 eats a level at 100 or 250 points, and 1000 for each level cleared.
    when 'snaked-out' then
      p_draw is null and p_level between 1 and 1000 and p_score % 50 = 0
      and p_score between (p_level - 1) * 1800 and (p_level * 8 - 1) * 250 + (p_level - 1) * 1000
      and p_seconds >= (p_level - 1) * 2
    -- Only wins count. Every card home is a move; the points top out near 745.
    when 'solitaire' then
      p_draw in (1, 3) and p_moves between 52 and 100000 and p_score <= 800 and p_seconds >= 20
    -- A level every 10 lines; 200 a line times the level at best, plus drops.
    when 'keys-to-bricks' then
      p_draw is null and p_moves between 0 and 10000 and p_level = p_moves / 10 + 1
      and p_score::bigint <= p_moves::bigint * 200 * p_level + 46 * (p_seconds::bigint * 4 + 10)
      and p_seconds >= p_moves * 0.4
    else false
  end, false)
$$;

-- p_mine_only = false: the top p_limit, plus the caller's own row if lower.
-- p_mine_only = true: just the caller's row.
-- Returns usernames, never account ids. Leaves out hidden scores and banned or
-- deleted accounts.
create function public.arcade_leaderboard(
  p_game text, p_period text, p_draw integer default null, p_limit integer default 10, p_mine_only boolean default false
) returns table (rank bigint, username text, score integer, seconds integer, moves integer, level integer, posted_at timestamptz, mine boolean)
language sql stable security definer set search_path = '' as $$
  with best as (
    select distinct on (s.user_id) s.*
    from public.game_scores s
    join public.users u on u.id = s.user_id and not u.is_banned and u.deleted_at is null
    where s.game = p_game and not s.hidden
      and s.draw_count is not distinct from p_draw::smallint
      and s.created_at >= case p_period
        when 'week'  then pg_catalog.date_trunc('week',  pg_catalog.now() at time zone 'America/New_York') at time zone 'America/New_York'
        when 'month' then pg_catalog.date_trunc('month', pg_catalog.now() at time zone 'America/New_York') at time zone 'America/New_York'
        when 'all'   then '-infinity'::timestamptz
      end
    order by s.user_id,
      case when p_game = 'solitaire' then s.seconds else -s.score end,
      case when p_game = 'solitaire' then s.moves else s.seconds end, s.created_at
  ), ranked as (
    select row_number() over (order by
        case when p_game = 'solitaire' then b.seconds else -b.score end,
        case when p_game = 'solitaire' then b.moves else b.seconds end, b.created_at, b.id) as rank,
      p.username, b.score, b.seconds, b.moves, b.level, b.created_at,
      coalesce(b.user_id = auth.uid(), false) as mine
    from best b join public.arcade_players p on p.user_id = b.user_id
  )
  select * from ranked r
  where r.mine or (not p_mine_only and r.rank <= least(greatest(p_limit, 1), 100))
  order by r.rank
$$;

-- The only way a score gets in.
create function public.arcade_post_score(
  p_game text, p_score integer, p_seconds integer, p_moves integer default null, p_level integer default null, p_draw integer default null
) returns table (rank bigint, personal_best boolean)
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  old record;
  better boolean;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not exists (select 1 from public.users u where u.id = me and not u.is_banned and u.deleted_at is null) then
    raise exception 'not_allowed';
  end if;
  if not exists (select 1 from public.arcade_players p where p.user_id = me) then raise exception 'no_username'; end if;
  if not public.arcade_run_is_possible(p_game, p_score, p_seconds, p_moves, p_level, p_draw) then
    raise exception 'score_not_possible';
  end if;

  -- One post at a time per player, so parallel requests can't slip past the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('arcade:' || me::text, 0));
  if (select count(*) from public.game_scores s
      where s.user_id = me and s.created_at > pg_catalog.now() - interval '1 hour') >= 30 then
    raise exception 'too_many_posts';
  end if;

  select l.score, l.seconds, l.moves into old from public.arcade_leaderboard(p_game, 'all', p_draw, 1, true) l;
  better := not found or case when p_game = 'solitaire'
    then (p_seconds, p_moves) < (old.seconds, old.moves) else p_score > old.score end;

  insert into public.game_scores (user_id, game, score, seconds, moves, level, draw_count)
  values (me, p_game, p_score, p_seconds, p_moves, p_level, p_draw);

  return query select l.rank, better from public.arcade_leaderboard(p_game, 'week', p_draw, 1, true) l;
end
$$;

revoke all on function public.arcade_run_is_possible(text, integer, integer, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.arcade_leaderboard(text, text, integer, integer, boolean) from public;
revoke all on function public.arcade_post_score(text, integer, integer, integer, integer, integer) from public, anon;
grant execute on function public.arcade_leaderboard(text, text, integer, integer, boolean) to anon, authenticated;
grant execute on function public.arcade_post_score(text, integer, integer, integer, integer, integer) to authenticated;

commit;
