# GoHighLevel email numbers in Insights: build plan (KD item 10)

Status: **plan only.** Nothing here is built, deployed or run. Rewritten
2026-12-30 after read-only tests against Kane's real GoHighLevel account
(`ghl-read-check`, run four times and then deleted).

The Email page (Insights → Email) pulls GoHighLevel's real totals for Kane's
marketing emails in automatically, and they replace the sample numbers.

## Lamont's decisions

- **Marketing emails only.** Automatic emails and order follow-ups don't count.
- **Both kinds of send.** Smart List bulk emails, and email campaigns.
- **The existing GoHighLevel key.** It now has `emails/schedule.readonly`,
  `emails/campaigns.readonly` and `emails/stats.readonly`, and was used for
  the tests.
- **Lead Connector, not Mailgun.** Kane's account sends through Lead
  Connector, GoHighLevel's own email service, with open and click tracking on.
- **KD hasn't chosen the tiles or how far back to go,** so this plan picks
  (sections 3 and 4).

## Summary

- **Where the numbers come from:**
  - The site lists Kane's bulk emails with GoHighLevel's v3 list.
  - For each one, it fetches the totals with the literal source
    **`bulk-actions`** and the row's **`sourceId`**: sent, delivered, opened,
    clicked, unsubscribed, bounces, complaints, replies and the rates.
  - It stores them, and keeps refreshing them for 30 days after each send.
- **Order follow-ups are left out:**
  - **Small sends:** anything that went to fewer than 10 people.
  - **Known follow-up subjects:** these are left out at any size.
  - **An admin override:** an admin can switch any email in or out, and the
    switch sticks.
- **Totals only:** GoHighLevel gives only totals for each email, never who
  opened what.
- **What has to be built:**
  - One new table, `ghl_email_stats`.
  - One new read-only Edge Function, `email-stats`.
  - The Email page changes.

## 1. What the tests proved (2026-12-30)

All on `https://services.leadconnectorhq.com`, with the site's existing key.

| Step | Request | Result |
|---|---|---|
| List bulk emails | `GET /emails/locations/{locationId}/campaigns/bulk-actions?limit=20`, header `Version: v3` | 200. 161 in all. Each row: `id`, `sourceId`, `source`, `name`, `status`, `scheduleType`, `emailMetadata` (subject and more), `createdAt`, `updatedAt`, `completedAt`, `deleted`. `id` and `sourceId` always differ. `source` is `contacts` on every row |
| Totals (v3) | `GET /emails/locations/{locationId}/campaigns/stats/bulk-actions/{sourceId}`, header `Version: v3` | 200 with **real numbers** for all 10 emails tried |
| Totals (v2) | `GET /emails/public/v2/locations/{locationId}/campaigns/stats/bulk-actions/{sourceId}`, header `Version: 2021-07-28` | 200, the **same numbers** as v3 |

The wrong choices, and what they gave:

| Request | Result |
|---|---|
| Either totals path with the row's `id` | 200, but **all 18 fields zero** |
| Either totals path with the row's `source` (`contacts`) in place of `bulk-actions` | 422 "Value must be: email-campaigns, workflow-campaigns, or bulk-actions" |
| The older `GET /emails/stats/location/{locationId}/bulk-actions/{id}` | 200, all zeros: the earlier test used `id` |
| Email campaigns list, `GET /emails/schedule?locationId=…` | 200, **0 campaigns.** Kane's has none yet |

**The fields in each total:** `sent`, `accepted`, `delivered`, `opened`,
`clicked`, `unsubscribed`, `complained`, `permanentFail` (hard bounce),
`temporaryFail` (soft bounce), `rejected`, `failed`, `replied`, and the rates
`openRate`, `clickRate`, `unsubscribeRate`, `complaintRate`, `bounceRate` and
`replyRate`. The response also carries `traceId`.

**The real numbers, Dec 20 to 29:**

| Completed | Subject | Sent | Delivered | Opened | Open rate | Clicked | Unsub. |
|---|---|---|---|---|---|---|---|
| Dec 29 | Kane's Komet Book Club Member Benefits | 84 | 83 | 28 | 33.7% | 0 | 0 |
| Dec 28 | CHARACTER SPOTLIGHT: Sandy Cozier | 84 | 83 | 39 | 47.0% | 0 | 0 |
| Dec 28 | How Did You Like it? | 4 | 4 | 3 | 75% | 0 | 0 |
| Dec 27 | More Funk Items Available… | 84 | 83 | 28 | 33.7% | 0 | 0 |
| Dec 25 | Toni at Random Available… | 84 | 83 | 29 | 34.9% | 0 | 0 |
| Dec 22 | Kane's Komet Book Club Member Benefits | 85 | 84 | 33 | 39.3% | 0 | 1 |
| Dec 21 | CHARACTER SPOTLIGHT: Saab Jeannot | 85 | 84 | 40 | 47.6% | 0 | 0 |
| Dec 20 | How Did You Like it? | 1 | 1 | 0 | 0% | 0 | 0 |
| Dec 20 | Your Package Is On The Way | 3 | 3 | 3 | 100% | 0 | 0 |
| Dec 20 | Thank You For Your Purchase | 3 | 3 | 3 | 100% | 0 | 0 |

**Clicks were 0 on all 10 emails, and the reason isn't known.** Click
tracking is said to be on. Either the emails had no tracked links, or clicks
aren't being recorded (for example, links rewritten by something else, or
tracking switched off for bulk sends). Until that's checked in GoHighLevel, the
Clicked and Click rate numbers can't be trusted. The page will say so while
every email shows 0 clicks (question 1).

**Opens run high:** Apple Mail and some other mail apps open emails
automatically. The page says so next to Open rate.

## 2. How the site finds each marketing email

### Fetching

The new Edge Function `email-stats` does all GoHighLevel calls. The key lives
only in Supabase. It only reads, and it has two actions:

**`list`**
- Pages through `GET /emails/locations/{loc}/campaigns/bulk-actions` (v3), 20
  at a time.
- On the first fill it goes back over all 161. After that it stops at the first
  email it already has that is more than 30 days old.
- It returns, per email: `id`, `sourceId`, `name`, subject, status,
  `scheduleType`, `completedAt`, `createdAt` and `deleted`. Nothing about
  recipients.
- It also checks `GET /emails/schedule` for email campaigns. None exist today
  (see "Email campaigns" below).

**`stats`**
- For each `sourceId` given (up to 10 a call), it fetches
  `GET /emails/locations/{loc}/campaigns/stats/bulk-actions/{sourceId}` (v3).
- If v3 fails, it falls back to the v2 path with `Version: 2021-07-28`.
- It returns the numbers only.

**Who can call it:** only the site's server.
- It proves it holds the service-role key by asking the database to accept
  that key on a table only the service role can read.
- **This avoids the exact-match check.** The test found that Supabase gives
  functions a newer-format key than the one the site holds, so an exact-match
  check would refuse the site.

### Keeping it up to date (automatic)

- **When an admin opens Insights → Email:** the site lists new emails, then
  refreshes totals for:
  - emails completed in the last 30 days, if their numbers are more than
    6 hours old;
  - emails never fetched;
  - at most 10 a page load; the rest on the next load.

  The page shows stored numbers at once and fills in the new ones on the next
  load, so it never waits on GoHighLevel.
- **A "Refresh now" button** runs the same refresh straight away.
- **After 30 days** an email's numbers count as settled and aren't fetched
  again. Opens keep trickling in for days, rarely after a month.
- **A daily scheduled refresh** (Vercel schedule) would keep numbers fresh
  even when nobody opens the page. Optional (question 3).

### Leaving out order follow-ups

Each email gets `is_marketing` (true or false) and a `reason`. In order, the
first rule that matches decides:

| # | Rule | Result |
|---|---|---|
| 1 | An admin has set an override | That choice, always |
| 2 | Not completed, or deleted | Not shown |
| 3 | The subject matches a known follow-up subject, compared without emoji, punctuation or case: "Your Package Is On The Way", "Thank You For Your Purchase", "How Did You Like it?", "We're Working On Your Orders" | Left out: "Order follow-up" |
| 4 | Sent to fewer than **10** people | Left out: "Small send (likely a follow-up or test)" |
| 5 | Everything else | Counted as marketing |

Kane's real marketing sends go to 83 to 85 people. The follow-ups in the test
went to 1 to 4, so 10 separates them with room to spare. The follow-up subject
list lives in the code and is short; adding one is a one-line change.

The left-out emails still appear on the page, under **"Not counted"**, with
their reason and an **Include** button. Nothing is hidden for good.

**What this could get wrong:**
- **A small real marketing email is left out.** A send to a small Smart List
  (say a VIP group of 6) or a resend to a few people. The admin has to spot it
  under "Not counted" and click Include.
- **A follow-up sent in a large batch would be counted,** if its subject isn't
  on the list. For example, a "Your order shipped" sent to 40 people after a
  big drop, or a renamed follow-up subject.
- **A marketing email that reuses a follow-up subject** is left out. Unlikely,
  but possible with "Thank you…" style subjects.
- **Tests sent to yourself** (1 to 2 people) are correctly left out.
- **The threshold is a guess from 10 emails.** If Kane's list shrinks below
  about 10, the rule needs lowering (question 2).

### Email campaigns

- **Today:** none exist (the list returned 0).
- **The totals path:** `.../stats/email-campaigns/{ID}`. The test couldn't
  check which ID it needs, because there was nothing to try.
- **The plan:**
  - list campaigns with `GET /emails/schedule`;
  - try the campaign row's `sourceId` first, then `id`;
  - store whichever gives non-zero numbers, with `ghl_source = 'email-campaigns'`.
- **Until a campaign exists,** this part ships untested and the page says
  "No email campaigns yet".
- **When Kane's sends the first campaign,** check that its numbers appear.

### Automatic emails

Workflow emails (order confirmations and other automations) aren't in the
bulk-actions list, and the plan never lists workflow campaigns. They can't
appear.

## 3. Database change (written out, not run)

It runs on its own after Lamont's approval, then the history line. Migration
`20261231000003_ghl_email_stats.sql`. It's a new table only, and no existing
data changes.

This replaces the earlier plan's change to `email_sends`, which is no longer
needed. The send log stays as it is: KD's own record of which group each email
went to, used for "orders after".

```sql
-- GoHighLevel's totals for each of Kane's bulk emails and email campaigns
-- (KD item 10). Totals only: GoHighLevel's stats have no per-person data and
-- none is stored. Written by the site's server; admins only.
create table public.ghl_email_stats (
  id                bigint generated always as identity primary key,
  ghl_source        text not null check (ghl_source in ('bulk-actions', 'email-campaigns')),
  -- The id the totals path needs (the list row's sourceId for bulk emails).
  ghl_source_id     text not null check (length(ghl_source_id) between 1 and 100),
  -- The list row's own id, kept for reference.
  ghl_row_id        text check (length(ghl_row_id) <= 100),
  name              text check (length(name) <= 300),
  subject           text check (length(subject) <= 300),
  status            text check (length(status) <= 40),
  completed_at      timestamptz,
  -- Totals, straight from GoHighLevel.
  sent              integer check (sent >= 0),
  accepted          integer check (accepted >= 0),
  delivered         integer check (delivered >= 0),
  opened            integer check (opened >= 0),
  clicked           integer check (clicked >= 0),
  unsubscribed      integer check (unsubscribed >= 0),
  complained        integer check (complained >= 0),
  hard_bounced      integer check (hard_bounced >= 0),   -- permanentFail
  soft_bounced      integer check (soft_bounced >= 0),   -- temporaryFail
  rejected          integer check (rejected >= 0),
  failed            integer check (failed >= 0),
  replied           integer check (replied >= 0),
  stats_fetched_at  timestamptz,
  -- Marketing or not (section 2). include_override is the admin's choice and
  -- always wins; null means "use the rules".
  is_marketing      boolean not null default true,
  excluded_reason   text check (length(excluded_reason) <= 100),
  include_override  boolean,
  first_seen_at     timestamptz not null default now(),
  constraint ghl_email_stats_source_unique unique (ghl_source, ghl_source_id)
);
create index ghl_email_stats_completed on public.ghl_email_stats (completed_at);

alter table public.ghl_email_stats enable row level security;
revoke all on public.ghl_email_stats from anon, authenticated;
grant select, update (include_override) on public.ghl_email_stats to authenticated;
create policy "admins read ghl_email_stats" on public.ghl_email_stats
  for select to authenticated using (public.is_admin());
create policy "admins set include_override" on public.ghl_email_stats
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
```

**Undo** (`supabase/proposed/ghl_email_stats_undo.sql`):

```sql
drop table if exists public.ghl_email_stats;
```

The undo loses the stored numbers and any Include or Leave out choices. The
numbers can be fetched again if the change is redone; the choices can't.

## 4. What the Email page shows

Insights → Email is admins only. Everything below the send log is sample data
today (`email(...)` in `lib/insights/sample.ts`). Once at least one marketing
email has numbers, the page goes live and the sample note goes.

| Part | Today (sample) | After (marketing emails completed in the period) |
|---|---|---|
| **Emails sent** tile | Made up | Sum of `sent`, against the previous period |
| **Opened** tile | Made up | Sum of `opened`, with open rate = opened ÷ delivered. Note: "some mail apps open emails automatically, so opens run high" |
| **Clicked** tile | Made up | Sum of `clicked`, with click rate = clicked ÷ delivered. While every email shows 0 clicks, the note reads "Clicks aren't coming through yet (being checked)" |
| **Unsubscribed** tile | Made up | Sum of `unsubscribed` |
| New, small line under the tiles | (none) | Delivered, hard and soft bounces, complaints, replies |
| **Sales from email** | Made up | From the site's own send log, as it already works: orders from the group in the 14 days after a logged send. Shown only where a send is logged. GoHighLevel gives no sales |
| **Opens and clicks by day** chart | Made-up daily line | **Opens by email:** one bar per email on its send date. GoHighLevel gives totals per email, not per day; the chart title says so |
| **Campaigns** table | Made-up rows | One row per marketing email: Subject, Sent on, Sent, Delivered, Opened, Open rate, Clicked, Unsubscribed, Bounced, Complaints, Numbers as of. CSV export. Up to 25, with Show all |
| **Not counted** (new, folded) | (none) | Left-out emails with their reason and an **Include** button. Counted emails get a **Leave out** button |
| **Refresh now** (new) | (none) | Refreshes now and shows when it last ran |

**What stops being sample:** `sent`, `opened`, `clicked`, `unsubscribed`,
`daily` and `campaigns` in the `email` sample report. `revenue` and `orders`
come from the send log as before.

**How far back:** everything GoHighLevel lists (161 emails today) is stored.
The page shows the chosen period, as every Insights page does. KD hasn't said,
so this is the plan's choice.

**If GoHighLevel can't be reached:** the stored numbers show with their "as of"
time, plus a short message. The page never breaks.

## 5. GoHighLevel access

**The key:** the existing one, `GHL_API_KEY`, stored only as a Supabase
function secret. Never in Vercel, the browser, logs or this plan.

**Scopes on it now:** `emails/schedule.readonly`, `emails/campaigns.readonly`
and `emails/stats.readonly`, plus the ones the site already used.
- **Which one each request needs is unclear.** GoHighLevel's docs name
  `emails/schedule.readonly` for the totals, and the v3 pages are empty.
  With all three on the key, every request worked.
- **Removing scopes:** don't remove any of the three without retesting.

**Location:** `GHL_LOCATION_ID`, already a secret.

**Rate limits:** 100 requests per 10 seconds, and 200,000 a day. A page load
makes at most about 12 calls; the first fill makes about 170 over a few page
loads.

**Version headers:**
- `v3` for the list and totals.
- `2021-07-28` for the v2 fallback and the campaigns list.

The v3 docs pages are empty shells, so the paths are proven only by the test.
If GoHighLevel changes them, the v2 fallback should keep the numbers coming,
and the page will say if both fail.

## 6. Build list, approvals, tests and open questions

### Needs Lamont's yes before building

1. **The database change** (section 3), run on its own on production. Undo:
   `supabase/proposed/ghl_email_stats_undo.sql`.
2. **Its migration history line,** added separately.
3. **The staging build,** committed and pushed to `staging` only:
   - the `email-stats` function code;
   - the site's routes;
   - the Email page;
   - the marketing rules.
4. **Deploying `email-stats`** to production Supabase. It's new, read-only,
   and calls only GoHighLevel's list and totals endpoints. No other function
   changes.
5. **Optional: the daily scheduled refresh** (question 3).

### Build list

1. `supabase/functions/email-stats`:
   - the `list` and `stats` actions;
   - read-only, with the service-role caller check described in section 2;
   - it never logs contact data.
2. `lib/email-stats/`:
   - the marketing rules (section 2), as plain functions with tests;
   - the refresh logic.
3. Admin-only routes:
   - `POST /api/admin/email-stats/refresh`;
   - `PATCH /api/admin/email-stats/[id]`, for include and leave out.
4. The Email page (section 4), plus `lib/insights` reading `ghl_email_stats`
   for admins.
5. `scripts/test-email-stats.ts`:
   - the rules against the 10 real emails above: the three follow-up subjects
     and the sends to 1 to 4 people are left out, and the 84 to 85 sends count;
   - the overrides;
   - the rates.

### What to test

- **Real numbers:** the page's totals for the Dec 29 "Book Club Member
  Benefits" send match GoHighLevel's own report for it: 84 sent, 83 delivered,
  28 opened.
- **Left out:**
  - "Your Package Is On The Way", "Thank You For Your Purchase" and "How Did You
    Like it?" sit under "Not counted" with the right reasons.
  - Include and Leave out stick across refreshes.
- **Refresh:**
  - a new bulk email appears after Refresh now;
  - emails over 30 days old aren't fetched again;
  - at most 10 fetches per page load.
- **Failure:** with the function unreachable, the stored numbers show with a
  message.
- **Access:**
  - employees can't open the page;
  - View As can't refresh or override;
  - the function refuses callers without the service-role key.
- **Privacy:** no email address, contact ID or email body in the table, the
  function's answers or the logs.
- **Email campaigns:** once the first one exists, its numbers appear. Untestable
  until then.

### Open questions

**For Lamont:**
1. **Clicks are 0 on all 10 emails.** Can you open one email in GoHighLevel
   (the Dec 29 Book Club one) and check whether its links are tracked and
   whether GoHighLevel's own report shows clicks? If its report shows clicks but
   the API says 0, the click numbers can't be used.
2. **Is "fewer than 10 people" right** for leaving out small sends? Are there
   ever real marketing emails to a small list?
3. **A daily automatic refresh,** or only when an admin opens the page or
   clicks Refresh now? Daily keeps numbers fresh, but adds a scheduled job.
4. **Any other follow-up subjects** to add to the list, for example the shipping
   or review emails?

**For KD:**

5. **The tiles:** sent, opened, clicked and unsubscribed (the plan's choice), or
   others?
6. **How far back to show:** the plan stores everything and shows the chosen
   period.

## Sources

- Read-only tests on 2026-12-30 (`ghl-read-check`, deployed and deleted four
  times); results above.
- [Get Campaign Statistics, V2 (2021-07-28)](https://marketplace.gohighlevel.com/docs/2021-07-28/ghl/emails/get-campaign-stats-under-campaigns-v-2.md)
- [Get Campaign Statistics (current, empty page)](https://marketplace.gohighlevel.com/docs/ghl/emails/get-campaign-stats/index.html)
- [Rate limits](https://marketplace.gohighlevel.com/docs/other/rate-limits)
- [New Email Campaign APIs (changelog, 2026-02-23)](https://ideas.gohighlevel.com/changelog/new-email-campaign-apis)

## As built (2026-12-30)

- **Database:** migration `20261231000003_ghl_email_stats.sql` ran on its own on
  production, exactly as in section 3, and its migration history line was
  added. Undo: `supabase/proposed/ghl_email_stats_undo.sql`.
- **Function:** `email-stats` deployed to production Supabase. The caller
  check differs from section 2 in one way: no table is readable by the service
  role alone, so the function asks Supabase Auth's admin endpoint
  (`/auth/v1/admin/users?per_page=1`) to accept the caller's key. Only the
  service role passes it, in either key format; the public key gets 403.
- **Paging:** the v3 list pages with `offset`; all 161 emails come back over 9
  pages with no repeats.
- **Refresh:** opening Insights → Email refreshes in the background after the
  page is sent (Next's `after()`), at most once every 5 minutes per server
  instance. "Refresh now" runs it straight away. No daily scheduled refresh.
  View As can't refresh or change Include / Leave out.
- **Sales from email:** the sample "Sales from email" tile is gone from the
  real view. Sales after an email stay in "Emails sent to interest groups",
  for sends logged there.
- **Opens by email:** shown as ranked bars (most opens first), with the table
  view by send date.
- **Code:** `lib/email-stats/` (rules, report, server refresh),
  `lib/insights/email-stats.ts`, `app/api/admin/email-stats/`,
  `components/admin/insights/email-stats-actions.tsx`, the Email page, the
  sample banner and the Email CSV export. Tests: `scripts/test-email-stats.ts`.
