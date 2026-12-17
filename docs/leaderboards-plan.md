# Komet Arcade leaderboards — plan

Status, 2026-12-17: **the screens are built on sample data. Nothing in the database has changed yet.**

## What KD asked for

- All three games stay free to play for everyone, with no sign-in.
- Each game gets a **public leaderboard**.
- **Posting a score needs an account.** Visitors sign in or create one at the moment they post.
- **Only usernames are shown publicly.** No names, emails or photos.
- Later: Book Club extras such as skins, card decks, tournaments and rewards. Not part of this work.
- The aim is to bring traffic, introduce the book characters, and turn players into customers and Book Club members.

## What is built (frontend, on `staging`)

| Piece | Where |
|---|---|
| Board under each game: This week / All time, top 10, your own row, a "Sample data" banner | `components/games/leaderboard.tsx` (`Leaderboard`) |
| "Post your score" box on each game-over or win screen | same file (`PostScore`) |
| Data layer: four functions the screens call | `lib/leaderboards/index.ts` |
| Generated sample boards, and posts kept in this browser only | `lib/leaderboards/sample.ts` |

**Posting flow**
1. **Signed out:** "Sign in to post your score" takes the visitor to `/login`, where they can also create an account. The run is held in `sessionStorage` for 30 minutes, and back on the game page the board offers to post it.
2. **Signed in, no username yet:** the player picks one: 3 to 20 letters, numbers or `_`. Because `@` isn't allowed, a username can never be an email address.
3. **Signed in with a username:** one button posts the score. The player sees their weekly rank and whether it's a personal best.

**How each game ranks:** Snaked Out and Keys to Bricks by highest score. Solitaire counts only wins, ranked by fastest time with fewest moves breaking a tie; Solitaire's points have a ceiling, so they can't separate good players. Each player appears once per board, with their best run.

Going live only changes the bodies of the four functions in `lib/leaderboards/index.ts` and sets `USING_SAMPLE_BOARDS = false`. The screens stay the same.

## Why the username is its own table

`users.display_name` can't be shown: the sign-up trigger fills it with the email address when someone doesn't give a name (`20260221000002_user_sync_trigger.sql`). The `users` row also holds the email itself. So usernames live in a separate table that has nothing else in it and is safe to read publicly.

## Database changes — each needs Lamont's go-ahead in chat

This project has only one Supabase database, and it's production. So none of this has been run, and it isn't saved as a migration file yet (see the memory note on migration ledger drift).

```sql
create extension if not exists citext;

-- Public: the only thing about a player anyone else ever sees.
create table public.arcade_players (
  user_id    uuid primary key references public.users(id) on delete cascade,
  username   citext not null unique check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  created_at timestamptz not null default now()
);

create table public.game_scores (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.arcade_players(user_id) on delete cascade,
  game       text not null check (game in ('snaked-out', 'solitaire', 'keys-to-bricks')),
  score      integer not null check (score >= 0),
  seconds    integer not null check (seconds > 0),
  moves      integer,
  level      integer,
  draw_count smallint,
  hidden     boolean not null default false,   -- admin can hide a cheated score
  created_at timestamptz not null default now()
);
create index on public.game_scores (game, created_at desc);

alter table public.arcade_players enable row level security;
alter table public.game_scores    enable row level security;

-- Anyone may read usernames and visible scores.
create policy "read usernames" on public.arcade_players for select using (true);
create policy "read scores"    on public.game_scores    for select using (not hidden or is_admin());
-- A player sets their own username once. Changes go through support.
create policy "choose username" on public.arcade_players for insert with check (auth.uid() = user_id);
-- No insert policy on game_scores: scores arrive only through the post-score
-- Edge Function (service role), which checks them first.
create policy "admin manages scores" on public.game_scores for all using (is_admin());
```

A view or RPC, `leaderboard(game, period)`, returns the best row per player joined to their username, plus the caller's own rank.

## Posting scores: the `post-score` Edge Function

Scores are computed in the browser, so a determined cheat can fake one. The function makes faking harder. It can't make it impossible:
- It requires a signed-in user who has a username.
- **Plausibility checks:** a score must fit the time played (each game has a maximum points-per-second), Solitaire needs at least 52 moves and a believable time, and level must match score.
- **Rate limit:** for example, no more than 30 posts per player per hour.
- **Admin tools:** Admin can hide a score, and bar a username if it's offensive. A blocked-words list runs when a username is chosen.

Stronger anti-cheat would mean replaying the game on the server. That's only worth it if there are prizes, which may come with KD's tournaments.

## Other work before going live

- **Privacy policy:** remove "(Planned)" from the leaderboard paragraph in `docs/privacy-policy-draft.md`. Leaderboards need an account, and accounts are for ages 13 and up.
- **Insights → Games:** report posts per game, new accounts created through "sign in to post", and how many players went on to shop.
- **Account page:** let players see their username, and ask for it to be changed.

## Questions for KD

1. **Solitaire:** rank by fastest win (as built), or by points? Should Draw 1 and Draw 3 have separate boards? Right now they share one, and Draw 3 is harder.
2. **Which boards:** This week and All time, as built? Add Today, or a monthly board for future prizes?
3. **When the week starts:** Monday at midnight Eastern, the same time zone as Insights?
4. **Changing usernames:** let players change it themselves (for example once a month), or only through support?
