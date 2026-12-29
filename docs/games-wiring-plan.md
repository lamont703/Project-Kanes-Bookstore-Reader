# Wiring up the games: step-by-step plan

Written 2026-12-27. Covers usernames, scores and leaderboards for Snaked Out, Solitaire and Keys to Bricks. KD's rules and the original design are in [leaderboards-plan.md](leaderboards-plan.md); where the two differ, this file wins.

**Rules for every step**
- The only database is production. A step marked **LIVE DB** runs only after Lamont says yes to that step in chat.
- Every database file is first tested on a throwaway in-memory Postgres, and has an undo script.
- One step at a time. Each ends with something Lamont can check.
- Code goes to `staging` only. Moving it to `main` is Lamont's action.

| # | Step | Live DB? | Status |
|---|---|---|---|
| 1 | Save the Snaked Out changes to staging | No | Built, waiting for Lamont's OK |
| 2 | Usernames: write and practice the database update | No | **Done**, 22 of 22 checks pass |
| 3 | Usernames: run it | **LIVE DB** | **Done** 2026-12-27 |
| 4 | Usernames: connect the screens, add to the account page | Writes usernames | **Done**, switched on locally |
| 5 | Scores and boards: write and practice the database update | No | **Done**, practiced |
| 6 | Scores and boards: run it | **LIVE DB** | **Done** 2026-12-27 |
| 7 | Connect all three games and their boards | Writes scores | **Done**, switched on locally; real play-through still to do |
| 8 | Admin tools: hide scores, rename or remove players, blocked words | Admin edits | **Done** 2026-12-28, `/admin/games` |
| 9 | Full test, clear test data, privacy policy, push to staging | **LIVE DB** (deletes test rows) | Needs approval |
| 10 | Go live | No | Lamont's action |

## 1. Snaked Out changes
Bigger keypad, slower start, new Games page logo. Check: play it on a real phone.

## 2 and 3. Usernames in the database
Files: `supabase/proposed/arcade_usernames.sql` and `arcade_usernames_undo.sql`. They sit outside `supabase/migrations` so nothing runs them by accident.
- Adds `arcade_players` (account, username, dates) and `arcade_blocked_names`, plus the check that enforces the blocked list. No existing table changes.
- Existing members get nothing until they choose a name.
- Before running: confirm that night's backup succeeded, and read through the blocked-names list.
- After running: move the file into `supabase/migrations`, and record it in the migration ledger.
- Check: the tables exist and are empty; sign-in, checkout and the dashboard still work.

## 4. Username screens
- `getUsername` and `setUsername` in `lib/leaderboards/index.ts` read and write `arcade_players`. "Taken" and "not allowed" come back as plain messages.
- Add the username, with a Change link, to the account page.
- Boards keep sample scores until step 7, so nothing may be pushed live in between.
- Check: choose a name, change it, sign out and in, and see it stick.

## 5 and 6. Scores and boards in the database
- `game_scores`: game, score, seconds, moves, level, draw count, hidden flag. Linked to `arcade_players`.
Files: `supabase/proposed/arcade_scores.sql` and `arcade_scores_undo.sql`.
- `arcade_post_score(...)`: the only way to add a score. Requires sign-in and a username; rejects impossible scores and more than 30 posts an hour; returns the weekly rank and whether it's a personal best.
- `arcade_leaderboard(...)`: top 10 plus the caller's own row for this week, this month or all time, in Eastern time. Returns usernames, never account ids. Leaves out hidden scores and banned accounts.
- **Change from the first plan:** a database function instead of a `post-score` Edge Function. Same checks, one less thing to deploy, and it can be practiced offline.
- Score limits are set per game from its real rules, including Snaked Out's new speed.
- A determined cheat can still fake a believable score. Prizes would need stronger checks first.

## 7. Connect the three games
- `getBoard` and `postScore` call the two functions; `USING_SAMPLE_BOARDS` becomes `false`, which removes the "Sample data" banner.
- Add an empty-board message ("Be the first") and an error message.
- Check, for each game: play signed out, then sign in and post; post a better and a worse score; look at each period; check Solitaire's Draw 1 and Draw 3 separately.

## 8. Admin tools
One admin page: recent scores with Hide / Show, players with Rename / Remove, and the blocked-words list. Admins only, not employees.

## 9. Before launch
- Test on a phone and a computer, as a member, a new account and a visitor.
- List the test scores and usernames, then delete exactly those once Lamont approves.
- Privacy policy: leaderboards are no longer "planned".
- Commit and push to `staging`.

## 10. Go live
Lamont promotes `staging` to `main`. This also ships everything else waiting there, including the Insights pages, which still show sample data to admins.

## Not part of this
Game-play stats (the visitor tracking plan), Book Club perks and tournaments, and KD's two open Solitaire questions: the Joker cards, and bigger card numbers on phones.
