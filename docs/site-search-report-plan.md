# Site search report: build plan (KD item 9)

Status: **plan only.** Nothing here is built, run or set up. Written 2026-12-30
from the code on `staging` (same as `main` after PR #27) and read-only checks on
the production database and the live site.

KD asked to see what customers search for on the site, including things the
store doesn't carry. The report's layout already exists in Insights.

**Lamont's decisions:**
- Every search counts, including from visitors who didn't accept tracking. Those
  are saved with no name attached.
- For signed-in customers who said yes to Marketing, KD can see who searched for
  what.

## Summary

- **There is one search box.** It's on Browse, and it searches book titles and
  authors only. It updates the page on every keystroke.
- **Searches are already recorded, but only partly.** The tracker records them,
  but only for visitors who said yes to Analytics, and it records a half-typed
  word as its own search. One search has been recorded so far.
- **What would be built:**
  - A separate search log that saves the finished search, how many books it
    found, and whether the store carries it at all (books *or* merch).
  - It saves no cookie ID, IP address, device or location, and the time is
    rounded to the hour.
  - It's linked to the account only when the person is signed in and has
    Marketing on.
  - It feeds the two search sections already in Insights, and adds a
    "who searched" list for admins.
- **Two problems found along the way:**
  - A search containing a comma or a bracket quietly finds nothing, so it would
    be counted as not carried.
  - Searching for merch always finds nothing, because the box only searches
    books. 28 shirts, hoodies and tees are on sale, yet "t shirt" finds 0.

  The plan fixes how both are *reported*. Fixing the search itself is a
  question for Lamont.
- **The privacy wording must change before this goes live.** Both the live
  policy and the cookie banner promise that nothing optional is recorded without
  a yes. Saving searches from people who declined tracking breaks that promise.

---

## 1. How search works today

### Where a visitor can search

There is **one** search box for customers: **Browse** (`/browse`),
`components/browse-filters.tsx`, with the placeholder "Search books or
authors...".

- **Not on other pages:** there's no search in the header, on More Funk (merch),
  in the Book Club, on the Characters page or in the games. Nothing links into
  Browse with a search already filled in.
- **Admin pages** have their own search boxes (users, orders, books, games,
  discussions, View As). Those are staff tools, not customer searches, and are
  never recorded.

### What happens when someone types

1. **The URL changes on every keystroke.** Typing "kane" changes it to
   `?q=k`, `?q=ka`, `?q=kan` and `?q=kane`; there's a leftover "Debounce or just
   update on enter" comment.
2. **Browse runs a new database query each time** (`app/browse/page.tsx`): only
   published books (not merch), with the genre filter if one is picked, and
   `title ilike %q% or author ilike %q%`.
3. **It shows a count and a page of results,** or "Your search criteria didn't
   yield any book signals from the galaxy."
4. **`<TrackSearch>` records a `search` event** with the term (lower-cased,
   trimmed, up to 100 characters) and the result count. This only happens with
   Analytics consent, and not in the admin draft preview.

### What's wrong with that for this report

| Problem | Effect |
|---|---|
| Every keystroke is a search | "kane" can be counted as "k", "ka", "kan" and "kane", if the page renders fast enough |
| Only books are searched | A search for a T-shirt or hoodie finds 0 books, although 28 merch items match "shirt", "hoodie" or "tee". The report would call it "Not carried" |
| A comma or bracket breaks the query | The text goes straight into a PostgREST `or=(…)` filter. `?q=a,b)` fails and quietly shows "no results" (checked on the live site: HTTP 200, the empty-results message). `%` and `_` also act as wildcards |
| The result count depends on the genre filter | A search that finds nothing within "Children" isn't proof that the store doesn't carry it |
| Analytics-consented visitors only | Most searches are never seen. Today there's 1 recorded search in total |
| The report only looks at the top 25 terms | "Searched for, but we don't carry it" is taken from those 25, so rare not-carried terms never show up |

## 2. How searches get saved

### Recording a search once it's finished

A new client component, `RecordSearch`, replaces `TrackSearch` on Browse:
- **When it records:** it waits until the search text has stayed the same for
  **1.5 seconds**. A half-typed word is never recorded.
- **Repeats:** the same term with the same genre filter isn't recorded twice
  within 30 minutes in the same tab. This is kept in memory only, with no cookie
  and no storage.
- **What it sends:** it POSTs `{ term, genre }` to a new route,
  `POST /api/search-log`. It sends the term and filter only; the result count is
  worked out by the server.

Debouncing the box itself (updating the URL 400 ms after typing stops) is a
small improvement for shoppers too. It's in the build list, but optional.

### The server route `/api/search-log`

It always answers 204 and saves nothing unless every one of these holds:

1. **The switch:** `SEARCH_LOG=on` in the server environment. It's off until
   Lamont turns it on, after the wording is live.
2. **Same site:** the `Origin` header is `www.kanesbookstore.com` (or the
   staging host).
3. **Not a bot:** the same bot filter as `/api/t`.
4. **Not staff:** the signed-in user, if any, isn't an admin or employee. Staff
   checking the shop aren't customers.
5. **A usable term:**
   - The term is trimmed, lower-cased, spaces collapsed, and cut to 100
     characters.
   - Empty terms and single characters are dropped.
   - **Personal details are never stored.** A term that looks like an email
     address, a phone number or a card number (7 or more digits in a row, or an
     "@") is dropped. It's counted only in a daily "hidden" total.
   - The genre filter is checked against the active genres. Anything else
     counts as none.

**Then the server works out the numbers itself:**
- **results:** the books the visitor was shown, with the same rules as the page
  (published books, their genre filter, title or author match). Special
  characters are escaped, so a comma, bracket, `%` or `_` is searched for
  literally.
- **merch_matches:** published merch whose title matches.
- **carried:** true if any published book in *any* genre, or any merch item,
  matches.

**Who it belongs to**, read from the cookies the same way `/api/t` does:
- `consented` is true if Analytics is on.
- `user_id` is set only when the person is signed in **and** Marketing is on.
  Otherwise it's empty.
- Nothing else is stored: no visitor ID, session, IP address, device, location,
  referrer or user agent.

**Then it saves one row** with the time rounded down to the hour.

**The old `search` events:** the tracker stops sending them, so nothing is
counted twice. The 1 old event stays where it is. The report reads only the new
log.

### How a no-results search is recognised

Each saved search has two answers, and the report shows a status from them:

| Status in the report | Rule | Means |
|---|---|---|
| **Found** | `results > 0` | The visitor saw matching books |
| **Merch only** | `results = 0` and `merch_matches > 0` | The store sells it, but search doesn't show merch |
| **Other genre** | `results = 0`, `carried`, a genre filter was on | It's in the catalog, just not in the genre they'd picked |
| **Not carried** | `carried` is false | Nothing in the store matches: a stocking idea |

"Searched for, but we don't carry it" lists **Not carried** only, across all
terms, not just the top 25.

## 3. Database change (written out, not run)

Like the earlier ones, this runs on its own after Lamont's approval, not with
`supabase db push`, and the migration history line is added separately. It would
be migration `20261231000002_search_log.sql`.

```sql
-- Site search log (KD item 9). Every search on Browse, whether or not the
-- visitor accepted tracking. Nothing that identifies the visitor is stored
-- unless they are signed in with Marketing on (then user_id). Written only by
-- the site's server (service role); only admins can read it.
create table public.search_log (
  id            bigint generated always as identity primary key,
  -- Rounded to the hour, so a search can't be matched to a visit by its time.
  searched_at   timestamptz not null default date_trunc('hour', now())
                check (searched_at = date_trunc('hour', searched_at)),
  term          text not null check (length(term) between 2 and 100 and term = lower(term)),
  -- The genre filter that was on, if any.
  genre         text check (length(genre) <= 100),
  -- Books the visitor was shown, as the page counts them.
  results       integer not null check (results >= 0),
  -- Published merch whose title matches (search doesn't show merch).
  merch_matches integer not null default 0 check (merch_matches >= 0),
  -- Anything in the store matches: a book in any genre, or merch.
  carried       boolean not null,
  -- Analytics was on.
  consented     boolean not null,
  -- Only when signed in with Marketing on. Deleted with the account.
  user_id       uuid references public.users(id) on delete cascade
);
create index search_log_searched_at on public.search_log (searched_at);
create index search_log_term on public.search_log (term);
create index search_log_user on public.search_log (user_id) where user_id is not null;

alter table public.search_log enable row level security;
revoke all on public.search_log from anon, authenticated;
grant select on public.search_log to authenticated;
create policy "admins read search_log" on public.search_log
  for select to authenticated using (public.is_admin());

-- Searches dropped because they looked like personal details: a count per day,
-- never the text.
create table public.search_log_hidden (
  day   date primary key,
  count integer not null default 0 check (count >= 0)
);
alter table public.search_log_hidden enable row level security;
revoke all on public.search_log_hidden from anon, authenticated;
grant select on public.search_log_hidden to authenticated;
create policy "admins read search_log_hidden" on public.search_log_hidden
  for select to authenticated using (public.is_admin());

-- Adds one to today's hidden count (the route can't do this in one statement
-- through the API otherwise).
create or replace function public.search_log_hide()
returns void language sql security definer set search_path = ''
as $$
  insert into public.search_log_hidden (day, count)
  values ((now() at time zone 'America/New_York')::date, 1)
  on conflict (day) do update set count = public.search_log_hidden.count + 1
$$;
revoke all on function public.search_log_hide() from public, anon, authenticated;
grant execute on function public.search_log_hide() to service_role;
```

**Undo** (`supabase/proposed/search_log_undo.sql`):

```sql
drop function if exists public.search_log_hide();
drop table if exists public.search_log_hidden;
drop table if exists public.search_log;
```

The undo deletes every saved search. Back them up first if they matter by then.

## 4. What the report shows

It goes in the two places that already exist, plus one new list. All of it is
for admins only (see section 6).

### Insights → Traffic → "Site searches"

| Part | Today | After |
|---|---|---|
| **Searches** tile | Sample, or for admins the Analytics-consented `search` events | Every saved search in the period. The note says how many were from visitors who declined tracking, e.g. "312, of which 201 without tracking" |
| **Found nothing** tile | Sample: "hoodie", "audiobook", "hardcover"…; live: `results = 0` | Searches with **Not carried** status, with the first three terms. A new line under it gives the **Merch only** count, so KD sees the merch problem |
| Table **Search** | Sample terms (kane, book club, sci fi, t shirt, candle, somes, hoodie, audiobook, hardcover, kane action figure, poster) | Real terms, grouped |
| **Times searched** | Sample | Count in the period |
| **Results found** | Sample | The most recent count for that term with no genre filter. If it was only ever searched with a filter, that latest count, marked "(in a genre)" |
| **Clicked a result** | Sample percentages; live shows — | **—**, with a hint "Not measured" (see question 4) |
| **Do we carry it?** | Found / Not carried | Found / Merch only / Other genre / Not carried |
| Rows shown | Top 25 | Top 50 by searches, with "Show all" and CSV export of every term |

### Insights → Products → "Searched for, but we don't carry it"

- Today it shows sample terms, or the live terms with 0 results taken from the
  top 25.
- Afterwards it shows **every** term with Not carried status in the period, most
  searched first, with Times searched and Last searched.
- A second small table, **"Sold here, but search can't find it"**, lists the
  Merch only terms. That gives KD the case for adding merch to search.

### New: Insights → Traffic → "Searches by signed-in customers"

- **What it lists:** each search saved to an account, with Customer, Search,
  Results, Status and When (to the hour). There's a filter by term, so KD can
  answer "who searched for hoodies?".
- **Whose searches appear:** only people who were signed in with Marketing on at
  the time. A note above the list says so, and gives how many searches had no
  name, so KD doesn't read the list as everyone.

### Which sample numbers this replaces

- `lib/insights/sample.ts`: the `searchDefs` list and `totalSearches`.
- For admins, also the live `search`-event numbers in `lib/insights/live.ts`
  (`traffic.searches` and `totalSearches`), which now come from `search_log`.
- **Employees** keep seeing sample search numbers on Products, as today (see
  question 6).

**When the log has data, it's live.** The search numbers show as real whenever
the table exists and has rows, even on a day the rest of Traffic were sample.
The section gets its own "Real numbers" label, so the per-report sample banner
doesn't mislead.

## 5. Privacy wording

This was checked against the live Privacy Policy and the cookie banner in
`components/consent/cookie-banner.tsx`, as served today.

### What the current wording promises that this would contradict

| Where | Live wording | Conflict |
|---|---|---|
| Policy, "Browsing on our site" | "**We record nothing optional until you say yes.**" | Searches from people who said no would be recorded |
| Policy, same section | "If you say yes to Analytics… we record… **what you search for**…" | It implies searches are recorded *only* with Analytics consent |
| Policy, same section | "To have your saved browsing deleted, contact us… and we'll delete it." / "We keep this information until you ask us to delete it." | Searches without a name can't be found again or deleted per person |
| Cookie banner intro | "**Nothing optional runs unless you turn it on.**" | Same as the first row |
| Cookie banner, Analytics | "Records the pages, books and products you look at, **what you search for**…" | Searches no longer depend on Analytics |
| Cookie banner, Marketing | "If you're signed in, saves what you browse to your account…" | It doesn't mention searches being saved to the account |

There's also one older line, outside this change but worth knowing about:
"We may collect non-personal information, such as browser type, **IP address**,
and browsing activity". That sits awkwardly with "We don't store your IP
address" further down. The search log stores no IP address either way.

### Exact changes to the Privacy Policy (for Lamont to approve)

**A.** In "Browsing on our site", first paragraph, take searches out of the
Analytics list:

> If you say yes to **Analytics** in your privacy choices, we record how you use
> our site: the pages you visit, the books and products you look at and what you
> add to your cart.

The rest of that paragraph is unchanged.

**B.** Replace "We record nothing optional until you say yes." with:

> Apart from the search counts described under "Searches on our site", we record
> nothing optional until you say yes.

**C.** Replace "To have your saved browsing deleted, contact us through our
Contact page and we'll delete it." with:

> To have your saved browsing and searches deleted, contact us through our
> Contact page and we'll delete them.

**D.** Add a new section after "Browsing on our site" (and before "Interest
groups and our emails", once that's live):

> ### Searches on our site
>
> When you use the search box, we save what you searched for and how many
> results it found, whether or not you've said yes to Analytics. That shows us
> what customers are looking for, including things we don't stock yet. These
> searches are saved without your name, account, cookie ID, IP address, device
> or location, and with the time rounded to the hour, so they can't be traced
> back to you. Please don't type personal details into the search box. If a
> search looks like an email address, phone number or card number, we don't save
> it.
>
> If you've said yes to **Marketing** and you're signed in, your searches are
> saved to your account along with your browsing, and Kane's Komets
> administrators can see what you searched for. Searches you make while
> Marketing is off are saved without your name.
>
> Searches saved without your name can't be found again or deleted one by one,
> because nothing connects them to you. Searches saved to your account are
> deleted along with your browsing when you ask us to delete it.

### Exact changes to the cookie banner (code, ships with the build)

| Where | New wording |
|---|---|
| Intro | We use necessary cookies to run the site: sign-in, your cart and checkout. With your OK we'd also like to record which pages, books and products you look at, to improve the store, and, if you're signed in, save that to your account so we can tailor what we send you. Nothing optional runs unless you turn it on, except that we count what's typed in the search box, with nothing that identifies you. |
| Analytics | Records the pages, books and products you look at and what you add to your cart. Not linked to your account. Helps us improve the store. |
| Marketing | If you're signed in, saves what you browse and search to your account, including browsing on this device since you turned this on, so we can tailor our emails and offers. Turn it off any time; unsubscribe from emails any time. |

The Global Privacy Control wording is unchanged.

**Ask everyone again?** Marketing now covers searches being saved to the
account. To get fresh consent, the consent version goes from 2 to 3, and
everyone sees the banner once more. Recommended; see question 2.

## 6. How it fits the browsing rules

| Rule | How the search log follows it |
|---|---|
| **Admin pages skipped** | Admin pages have no customer search box, and the route only accepts searches from Browse. A signed-in admin or employee searching on Browse isn't recorded either |
| **Preview pages skipped** | Browse shown inside the admin draft preview doesn't mount `RecordSearch` (it already skips `TrackSearch`). `/preview/…` is never recorded |
| **Admins only** | The tables are readable only through `is_admin()`. The report sections render only when the viewer is an admin, which the existing role check enforces, so View As can't open them. "Searches by signed-in customers" shows names, so it's admins only without exception |
| **Delete Browsing History** | The existing button (`DELETE /api/admin/analytics/customer/[id]`) also deletes `search_log` rows with that `user_id`. The dialog says "pages, books, products **and searches**", and the toast gives the count. Searches without a name can't be found per person, so they stay. The policy wording (D) says so |
| **Marketing turned off** | Searches after that are saved without a name. Already-saved searches stay with the account until deleted, the same as browsing |
| **Bots** | The same filter as `/api/t` |
| **Tracking switch** | The log has its own switch, `SEARCH_LOG=on`, so it can go live only after the wording, independently of `NEXT_PUBLIC_FIRST_PARTY_TRACKING` |
| **Interest groups** | Searches aren't used for interest groups. That would be a separate decision and a wording change |

## 7. Build list, tests and open questions

### Build list (after approval)

1. The database change in section 3, approved and run on its own, then the
   history line.
2. `RecordSearch` with the 1.5-second settle and the 30-minute repeat guard. It
   replaces `TrackSearch` on Browse, and the tracker stops sending `search`.
3. `POST /api/search-log`, with the checks and the personal-details filter. It
   counts results with the same rules as Browse, plus merch.
4. An escaping fix in the count (and, if Lamont says yes, in Browse's own query:
   question 3).
5. Report changes on Traffic and Products, plus the new "Searches by signed-in
   customers" list. All admins only.
6. Delete Browsing History also deletes linked searches, with the dialog and
   toast updated.
7. The cookie banner wording (section 5), behind the `SEARCH_LOG` switch, so the
   old wording stays until the switch is on.
8. Optional: debounce the search box by 400 ms.

### Going live, in order

1. Merge.
2. Lamont approves the policy wording and it's published.
3. `SEARCH_LOG=on` in Vercel (Production).
4. Check with one test search.

### What to test

**Recording:**
- Typing "kane" quickly saves **one** row. Pausing on "ka" for less than
  1.5 seconds saves nothing for "ka".
- Each consent state:

  | Consent and sign-in | Saved as |
  |---|---|
  | No choice made, or Reject optional | `consented` false, no `user_id` |
  | Analytics only | `consented` true, no `user_id` |
  | Analytics and Marketing, signed out | No `user_id` |
  | Analytics and Marketing, signed in | `user_id` set |

- Signed in as an admin or employee: nothing saved.
- The admin draft preview of Browse, and `/preview/browse`: nothing saved.
- A search like `name@example.com` or `555 123 4567`: no row; today's hidden
  count goes up by 1.
- Bot user agent, wrong `Origin`, or the switch off: nothing saved, still 204.
- No row anywhere has an IP address, visitor ID, device or location, and every
  `searched_at` is on the hour.

**Counting:**
- "t shirt" gives `results` 0, `merch_matches` above 0, status Merch only.
- A term found only outside the chosen genre gives Other genre.
- A made-up word gives Not carried.
- `a,b)` and `50%` are counted literally and don't break.

**Report:**
- The totals match a read-only count.
- Not-carried terms below the top 25 appear.
- Employees see no search data.
- View As as a non-admin can't see the customer list.

**Deleting:**
- Delete Browsing History removes the customer's searches.
- Other customers' searches and unnamed searches are unchanged.

**The rest of the site:** Browse still searches, filters and pages as before.
Nothing is recorded while the switch is off.

### Open questions

**For Lamont:**
1. **Should GPC change anything?** Visitors whose browser sends Global Privacy
   Control would still have their unnamed searches counted. The plan does
   count them, since nothing about them is stored. Say if you'd rather skip
   them.
2. **Ask everyone again?** Should the consent version go to 3, so people who
   already said yes to Marketing are asked again now that it covers searches?
   Recommended.
3. **Fix the search itself?** Make commas and brackets work, and include merch
   in search results. That changes what shoppers see, so it's outside this
   report. The report would then show fewer Merch only terms.
4. **"Clicked a result":** measure it, or leave it as —? Measuring needs a link
   between a search and the next page view. That's only possible for visitors
   with Analytics on, and it means storing a visit ID with their searches.
   The plan leaves it out.
5. **Keep for how long?** Browsing is kept until someone asks for it to be
   deleted. Unnamed searches can't be deleted on request. Keep them forever, or
   delete them after, say, two years?

**For KD:**

6. **Should employees see the unnamed "don't carry it" list on Products?** It
   would help them with stocking, and it has no names. The plan keeps it admins
   only, as decided, unless KD says otherwise.
7. **Should a search count when the visitor had a genre filter on?** The plan
   counts it, but marks Other genre instead of Not carried.

---

## As built (2026-12-30)

Approved by Lamont on 2026-12-30: the database change (run on production) and
the build (on `staging`). Lamont's answers: count every search, unnamed without
consent; admins see named searches (signed in, Marketing on); ask everyone again
at launch (consent version 3); fix the search box, with commas and brackets
working and merch in the results; leave "Clicked a result" out; keep unnamed
searches indefinitely. The Privacy Policy and banner wording in section 5 are
approved as written and go live together with the switch, not before.

Departures from the plan:

- **The switch is `NEXT_PUBLIC_SEARCH_LOG=on`, not `SEARCH_LOG`.** The cookie
  banner runs in the browser and has to change wording with it. It also needs
  `NEXT_PUBLIC_FIRST_PARTY_TRACKING=on`, and changing it needs a redeploy.
- **Merch now shows in search results** (a "Merch matching …" section under the
  books, up to 12, with a link to More Funk). So "Merch only" now means "no books
  matched, merch did and was shown". The Products page's "Sold here, but search
  can't find it" table was left out, because search does find merch now.
- **The search box waits 400 ms after typing** (Enter searches at once). The
  log still waits 1.5 seconds for the search to settle.
- **"Clicked a result" is gone** from Traffic, sample or real.

While the switch is off, nothing changes for shoppers except the search fixes:
nothing goes into `search_log`, the banner keeps today's words, nobody is asked
again, and Browse still sends the old `search` event under Analytics consent.

Files: `lib/search/catalog-search.ts` (cleaning, escaping, personal-details
check, statuses), `app/api/search-log/route.ts`,
`components/analytics/record-search.tsx`, `lib/insights/searches.ts`, plus changes
to Browse, the search box, Traffic, Products, the Traffic CSV, the consent
version, the banner, and Delete Browsing History (route and dialog). Tests:
`npx tsx scripts/test-site-search.ts --live`.

Migration `20261231000002_search_log.sql` ran on production on 2026-12-30. Its
migration history line has **not** been added; that needs its own yes. Undo:
`supabase/proposed/search_log_undo.sql`.
