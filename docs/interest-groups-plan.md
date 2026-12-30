# Interest groups and targeted emails: build plan (item 6)

Status: **plan, updated with Lamont's answers.** The database change (section 6)
was run on production on 2026-12-30 with Lamont's approval, as
`supabase/migrations/20261231000001_interest_groups.sql`. Nothing else is built
or set up. First written 2026-12-29 from the code on `staging` and read-only
counts on the production database; counts refreshed 2026-12-30.

## As built (2026-12-30, on `staging`)

Steps 3 to 7 and 11 are built. Nothing is deployed and nothing reaches
GoHighLevel yet.

**What's where:**

| Piece | Where |
|---|---|
| Character picker | Book edit page (`components/admin/book-characters-picker.tsx`). It saves on its own button. New books get theirs after the first save |
| Interest groups, Who comes back, What each group spends | Insights → Customers, admins only |
| Look against sell, by genre group and by crew | Insights → Products, admins only |
| Email send log, with typed-in opens and clicks | Insights → Email. The rest of that page is still sample data and says so |
| Tag rules, shared by the Preview and the function | `supabase/functions/_shared/interest-diff.ts` |
| Tagging function, not deployed | `supabase/functions/interest-sync/` |
| `active-subscriber` fix, not deployed | `supabase/functions/email-ops/` |
| Removal when Marketing is turned off | `app/api/consent/marketing-off`, plus `reportMarketingOff()` in the tracker |
| Removal on Delete Browsing History | The delete route now runs the update for that person |

**Preview** isn't a separate button. The "Would add" and "Would remove" columns
in Insights → Customers *are* the preview, worked out from the database alone.
They can't see tags removed by hand in GoHighLevel; the real update finds those.

**Safety locks:** nothing can tag anyone until all of these hold.
1. `INTEREST_TAGGING=on` in Vercel (server-side, Production). It's off until set.
2. The live Privacy Policy contains the heading "Interest groups and our emails".
   The site checks this itself on every update.
3. `interest-sync` is deployed, with its own `INTEREST_TAGGING=on` Supabase
   secret. Without that secret it refuses anything but a dry run.

While any lock is off, the Update button is greyed out with the reason, the
section says "Not switched on yet", and the automatic removals do nothing. The
Marketing-off time is still recorded meanwhile, so the first real update puts
those people right.

**How it was checked:**
- `scripts/test-interest-groups.ts`: 16 checks of the tag rules and crews, with
  no GoHighLevel and no database.
- The live `interest_groups_desired` function matches the migration file
  exactly. The site's genre combining matches it for all 18 genres (13 groups),
  checked read-only.
- `tsc` shows no new errors. Deno type-checks both functions.
- `next build` was run in a copy of the project.
- Not tried in a browser, and never run against GoHighLevel.

Lamont's answers came by way of another session. Each is marked below as
**decided** (Lamont's own words), **suggested** (Lamont raised no objection) or
**open**.

## Summary

- **Groups:**
  - 13 genre groups. That's the site's 18 genres with five near-duplicate pairs
    combined, for grouping only; the site's genres stay as they are.
  - 8 character groups, one per crew. They start empty until KD marks the
    characters in each book.
- **Who joins:** anyone who buys a book in the group, or who views two
  different books in it within 90 days with that browsing linked to their
  account under Marketing consent. Gifted books don't count. Purchase-based
  membership never ends.
- **Group sizes today:** Sports 16, Self-Help 5, Spiritual 4, Adult 3, Crime 2,
  PTP 2, Children 1, Cooking 1. Everything else has 0, including every character
  group.
- **Tags:** the site adds and removes `interest-…` tags in GoHighLevel and never
  touches any other tag.
  - A tag someone removes by hand in GoHighLevel stays off.
  - Turning Marketing off removes browsing-based groups straight away.
- **GoHighLevel:** Lamont sets up the lists and sends each email with KD.
  Nothing in GoHighLevel sends automatically.
- **Also in this build:** a fix so `active-subscriber` comes off when a
  subscription is cancelled.
- **Lamont approves three things separately:** the build, the database change
  and the privacy wording.

## Answers

| # | Question | Answer | Status |
|---|---|---|---|
| 1 | Do gifted books count as purchases? | No. Neither books an admin gave for free nor books that came free with a Book Club signup count | Decided |
| 2 | Combine the near-duplicate genres? | Yes, for grouping only. The genres on the site stay as they are | Decided |
| 3 | Characters: per character, per crew or per world? | The 8 character groups (crews). KD marks which characters are in each book, in the admin book form. Genre groups can start before that | Decided |
| 4 | Do purchase-based groups end? | No end date | Decided |
| 5 | Leave out admin and employee accounts? | Yes | Suggested |
| 6 | Tag removed by hand in GoHighLevel? | The site leaves it off | Suggested |
| 7 | Who does the GoHighLevel work? | Lamont sets up the lists, and works with KD to send the emails | Decided |
| 8 | Does any GoHighLevel workflow start on any tag being added? | Lamont checks before launch | **Open, launch blocker** |
| 9 | Turning Marketing off? | Removes browsing-based groups right away, with the small extra build and wording change | Decided |
| 10 | Opens and clicks? | Typed in from GoHighLevel's reports for now | Suggested |
| 11 | `active-subscriber` stays after a cancellation | Fix it in the same build | Suggested |
| – | Are "PTP" and "Kane's Book Selection" real interests? | Lamont or KD will say. Until then the plan treats them as genre groups, and a list is only made for one if they say yes | **Open** |

---

## 1. Are books linked to genres and characters?

### Genres: yes, one per book, complete

- **Coverage:** all 1,366 published books have exactly one genre (`books.genre`,
  naming a row in `book_genres`). Merch has `merch_category` instead and isn't
  part of this. `series_name` is empty everywhere.
- **Combining genres (decided):** five pairs become one group each, for
  grouping only. No book's genre changes.

| Group | Made from | Published books |
|---|---|---|
| Self-Help | Self-Help + Self Help, Business & Money | 851 |
| Children | Children + Children & Young Readers | 148 |
| Crime | Crime + Crime, Mystery, Thriller, Street Literature | 105 |
| Adult | | 61 |
| PTP (open) | | 52 |
| Kane's Book Selection (open) | | 46 |
| Spiritual | Spiritual + Faith & Spirituality | 36 |
| Sports | | 33 |
| History, Biography, & Black Culture | | 19 |
| Cooking | Cooking + Cooking, Food & Lifestyle | 12 |
| Fantasy, Sci-Fi & Speculative | | 1 |
| General, Literary & Classic Fiction | | 1 |
| Romance & Adult Fiction | | 1 |

The combining lives in one place: a small lookup inside the database function
in section 6. If a new near-duplicate genre is added later, it's one line.

### Characters: no link yet, so KD marks them

The 57 characters live only in `lib/characters.ts`. Nothing in the database
links a character to a book, and matching on book text doesn't work: "Kane"
appears in 1,213 books, and only about 11 books name any other character.

So KD ticks the characters in each book, in the admin book form. The site
stores each character and works out the crew from it. The groups are the 8 crews
(decided):

| Crew | World | Characters | Tag |
|---|---|---|---|
| 3KG Syndicate | Florida crime saga | 24 | `interest-crew-3kg-syndicate` |
| Cozier Clan | Florida crime saga | 6 | `interest-crew-cozier-clan` |
| Vietnamese Cartel | Florida crime saga | 4 | `interest-crew-vietnamese-cartel` |
| The Riders | Florida crime saga | 4 | `interest-crew-the-riders` |
| Independent | Florida crime saga | 2 | `interest-crew-independent` |
| Kane | World of Kane | 1 | `interest-crew-kane` |
| Kane's consorts | World of Kane | 4 | `interest-crew-kanes-consorts` |
| Kane's children | World of Kane | 12 | `interest-crew-kanes-children` |

Storing the character (and not just the crew) means a per-character group could
be added later without KD marking the books again.

## 2. How many people each group would have today

Counts only, from production, under the decided rules: purchases only (not
gifts or Book Club books), readers only, genres combined.

- **Eligible:** 41 accounts (all readers with a GoHighLevel contact; none banned).
  The 3 admin accounts are left out, and there are no employees yet.
- **Buyers:** 26 eligible people have bought a book. 3 of them are in two or
  more groups, so never add group sizes together.

| Genre group | People |
|---|---|
| Sports | 16 |
| Self-Help | 5 |
| Spiritual | 4 |
| Adult | 3 |
| Crime | 2 |
| PTP (open) | 2 |
| Children | 1 |
| Cooking | 1 |
| Kane's Book Selection, History…, Fantasy…, General…, Romance… | 0 |
| **All 8 crews** | 0 until KD marks books |

**Browsing** adds nobody yet. The only linked browsing belongs to an admin
(the test account), which is left out anyway.

**Gifts not counting** keeps Crime at 2. If gifts had counted, it would have
been about 20.

## 3. How tags get added and removed

### Today

- **Adding:** `ghl-sync` adds `app-user`. `email-ops` adds `order-confirmed`,
  `order-id-…`, `premium-welcome`, `active-subscriber`, `sub-cancelled`,
  `user-banned` and `payment-failed`. `contact-submit` adds `website-contact`.
- **Removing:** nothing ever does. `_shared/ghl-client.ts` has no remove call.

### Planned

**Tag names:**
- Genre tags are `interest-genre-<slug>`, for example `interest-genre-sports`
  and `interest-genre-self-help`.
- Crew tags are `interest-crew-<slug>`, from the table above.
- The site only ever adds or removes tags starting with `interest-`.

**What the site keeps:**
- **Who should be in each group** is worked out fresh each time by a database
  function, from orders, linked browsing and the characters KD marked.
- **`interest_tags`** records what the site has put on each contact.
- **`interest_tag_blocks`** records tags the site must not put back.
- **`marketing_withdrawals`** records when someone last turned Marketing off.

**Each update, per person:**
1. Read the contact's current tags from GoHighLevel.
2. If a tag the site put on is no longer there, someone removed it by hand. Add
   it to `interest_tag_blocks`, and never add it again (suggested answer 6). An
   admin can lift a block from Insights.
3. Add each tag the person should have that isn't blocked and isn't already
   there.
4. Remove each tag the site put on that the person no longer qualifies for.
5. Update `interest_tags`.

That's one read per person, plus any adds or removes: about 41 reads per update
today. The update works in small batches to stay under GoHighLevel's rate limit.

**When a tag comes off:**

| Situation | What happens |
|---|---|
| Purchase-based membership | Never ends (decided) |
| Browsing-based, with fewer than 2 different books viewed in the last 90 days | Removed on the next update |
| **Person turns Marketing off** | Browsing-based tags are removed straight away (decided; see the next part) |
| Admin uses **Delete Browsing History** | Browsing-based tags are removed straight away |
| Account banned, deleted, or made admin or employee | All interest tags are removed on the next update |
| A book's genre changed, or KD unmarks a character | Recalculated on the next update |
| Someone removes a tag by hand in GoHighLevel | Stays off (suggested) |
| Person unsubscribes from email | Tags stay; GoHighLevel's do-not-disturb stops the emails |

### Turning Marketing off removes browsing groups right away (decided)

Today the site isn't told when someone turns Marketing off: the choice lives
only in the browser's cookie. The extra build:

1. **In the browser:** when Marketing goes from on to off, the consent code calls
   a new route, `POST /api/consent/marketing-off`, before clearing anything.
2. **On the server**, the route works out whose account it is:
   - from the sign-in cookie if signed in;
   - otherwise from the browser's visitor ID (`kk_vid`), if that browser's
     browsing was linked to an account.

   If neither gives an account, there's nothing to remove. The route always
   answers 204, so it reveals nothing about accounts.
3. **The route** records the time in `marketing_withdrawals` and runs the update
   for that one person. Browsing from before that time no longer counts toward
   a group, so their browsing-based tags come off at once. The browsing itself
   stays saved, as the privacy policy already says.
4. **If they turn Marketing back on later,** only browsing from then on can put
   them back in a group.
5. **The edge cases:**
   - Signed out, in a browser that was never linked: the site doesn't know
     whose groups to remove. That's rare, because browsing-based groups need
     linked browsing in the first place.
   - Cleared cookies, or a different browser: the same applies. Those groups
     still end within 90 days, or straight away if they ask through the
     Contact page.

### The `active-subscriber` fix (suggested)

- **Cancelling:** in `email-ops`, `SUBSCRIPTION_CANCELLED` also removes
  `active-subscriber`.
- **Rejoining:** `WELCOME_PREMIUM` already adds it back.
- **Check first:** whether any GoHighLevel list or workflow relies on that tag
  staying. Lamont can see that in GoHighLevel.

## 4. What gets built, in order

### Steps

1. **Before any building, confirmations (open):**
   - "PTP" and "Kane's Book Selection": real interests?
   - The GoHighLevel workflow check (question 8). This only blocks launch, not
     building.
2. **Database change** (section 6). **Done 2026-12-30**, approved by Lamont.
3. **Character picker in the book form:** KD ticks characters, grouped by crew.
   It writes `book_characters`, and employees can use it too. KD can start
   marking books as soon as this is merged. Genre groups don't wait for it.
4. **Insights → Customers → Interest groups, read-only:**
   - each group with its member count, split into by purchase and by browsing;
   - blocked tags, each with **Lift block**;
   - no names, and no GoHighLevel calls yet.

   This lets Lamont check the numbers before anything reaches GoHighLevel.
5. **Tagging in GoHighLevel:**
   - `removeTagsFromContact` and `getContactTags` in `_shared/ghl-client.ts`.
   - A new Edge Function, `interest-sync`, admin only, with `dry_run` and an
     optional `user_id`.
   - **Preview** and **Update GoHighLevel** buttons on the Insights section.
   - Deploying the function needs approval.
6. **Marketing-off route** (section 3), plus Delete Browsing History calling
   `interest-sync` for that one person.
7. **The `active-subscriber` fix** in `email-ops`. Deploying it needs approval.
8. **Privacy wording** goes live (section 7), approved by Lamont. **This must be
   live before step 9.**
9. **First real run:**
   - **Preview** for everyone, then **Update GoHighLevel** for everyone.
   - The test account is an admin and left out. So to try the tagging on one
     person first, use **Update** with that person's `user_id`, chosen by
     Lamont.
10. **GoHighLevel, by Lamont:** lists, the first email, and the send with KD
    (below).
11. **Measurement** (section 5): the Products and Customers additions, and the
    Email page going live from the send log.

### By hand in GoHighLevel (Lamont)

1. **Before launch,** check that no workflow starts on "Contact tag added" for
   any tag (question 8). Also check that nothing relies on `active-subscriber`
   staying after a cancellation.
2. **Tags:** nothing to create; GoHighLevel creates each tag on first use.
3. **Smart Lists:**
   - For each group with members, go to Contacts → Smart Lists and filter on
     **Tag is** `interest-genre-sports` (for example).
   - Name it, for example, "Interest: Sports".
   - Start with the groups that have people: Sports, Self-Help, Spiritual,
     Adult, Crime, Children and Cooking. Add PTP once it's confirmed.
4. **The email:** written with KD in Marketing → Emails. Every link to the site
   carries
   `?utm_source=ghl&utm_medium=email&utm_campaign=<group>-<yyyymmdd>`, for
   example `sports-20270115`.
5. **Before each send:**
   - Click **Update GoHighLevel** on the site.
   - Open the Smart List and check who's on it.
   - On the first send, confirm that contacts with email do-not-disturb on are
     skipped.
6. **Send to the Smart List by hand.** Do it every time, even for one person.
7. **Log it** on the site: Insights → Email → Log a send, with the same campaign
   name. Afterwards, type in the opens and clicks from GoHighLevel's report
   (suggested answer 10).
8. **No workflows** on `interest-…` tags.

## 5. Measuring the four things

All the numbers are small: show counts first, and don't read much into a group
of fewer than about 10.

**1. What people look at against what sells** (Insights → Products)
- For each genre group and each crew: book views and add-to-carts, against units
  sold and revenue, plus sold ÷ viewed.
- Views and add-to-carts come from all Analytics-consented browsing, linked or
  not. Sales come from orders, for everyone.
- These sit as "By genre group" and "By crew" tables, next to the per-book
  tables that are already live.

**2. Who comes back** (Insights → Customers, already live)
- *First-time* is 1 order and *repeat* is 2 or more.
- *Gone quiet* means they bought before, but have no order and no linked visit
  in the last 90 days.
- Shown month by month.

**3. What each group spends** (Insights → Customers → Interest groups)
- For each group: total order value, spend per member and orders per member,
  for the period selected.
- An order counts toward a group only if the person was already in it on the
  order's date. Purchase-based members are counted from their first purchase in
  the group.
- Overlaps are shown, never added together.

**4. Whether sales follow the emails** (Insights → Email, sample data today; live
from the send log). For each logged send:
- **(a)** The group's orders in the 14 days after the send, against the 14 days
  before. This uses orders only, so it works whatever people's cookie choices.
- **(b)** Visits carrying that campaign name, and orders from those visitors
  within 7 days. This covers only people with Analytics on, and Marketing on to
  tie a visit to an order.
- **(c)** Opens and clicks, typed in from GoHighLevel.

`analytics_sessions` already stores `utm_source`, `utm_medium` and
`utm_campaign`.

## 6. Database change (written out, not run)

It runs on its own after Lamont's approval, not with `supabase db push`. It goes
in as one migration file, `supabase/migrations/<timestamp>_interest_groups.sql`.

```sql
-- Interest groups for targeted emails.

-- Which characters appear in which books. KD ticks them in the book form; the
-- crew comes from lib/characters.ts and is stored alongside.
create table public.book_characters (
  book_id        uuid not null references public.books(id) on delete cascade,
  character_slug text not null check (character_slug ~ '^[a-z0-9-]{1,60}$'),
  crew_slug      text not null check (crew_slug in (
                   '3kg-syndicate', 'cozier-clan', 'vietnamese-cartel', 'the-riders',
                   'independent', 'kane', 'kanes-consorts', 'kanes-children')),
  created_at     timestamptz not null default now(),
  primary key (book_id, character_slug)
);
create index book_characters_crew on public.book_characters (crew_slug);
alter table public.book_characters enable row level security;
revoke all on public.book_characters from anon, authenticated;
grant select, insert, delete on public.book_characters to authenticated;
create policy "catalog editors read book_characters" on public.book_characters
  for select to authenticated using (public.is_catalog_editor());
create policy "catalog editors add book_characters" on public.book_characters
  for insert to authenticated with check (public.is_catalog_editor());
create policy "catalog editors remove book_characters" on public.book_characters
  for delete to authenticated using (public.is_catalog_editor());

-- The interest tags the site has put on each GoHighLevel contact.
-- Written only by the interest-sync function (service role).
create table public.interest_tags (
  user_id      uuid not null references public.users(id) on delete cascade,
  tag          text not null check (tag ~ '^interest-(genre|crew)-[a-z0-9-]{1,60}$'),
  reason       text not null check (reason in ('purchase', 'browsing')),
  qualified_at timestamptz not null,
  synced_at    timestamptz,
  primary key (user_id, tag)
);
create index interest_tags_tag on public.interest_tags (tag);
alter table public.interest_tags enable row level security;
revoke all on public.interest_tags from anon, authenticated;
grant select on public.interest_tags to authenticated;
create policy "admins read interest_tags" on public.interest_tags
  for select to authenticated using (public.is_admin());

-- Tags someone removed by hand in GoHighLevel: the site doesn't put them back.
-- Added by interest-sync; an admin can lift one (delete the row).
create table public.interest_tag_blocks (
  user_id    uuid not null references public.users(id) on delete cascade,
  tag        text not null check (tag ~ '^interest-(genre|crew)-[a-z0-9-]{1,60}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, tag)
);
alter table public.interest_tag_blocks enable row level security;
revoke all on public.interest_tag_blocks from anon, authenticated;
grant select, delete on public.interest_tag_blocks to authenticated;
create policy "admins read interest_tag_blocks" on public.interest_tag_blocks
  for select to authenticated using (public.is_admin());
create policy "admins lift interest_tag_blocks" on public.interest_tag_blocks
  for delete to authenticated using (public.is_admin());

-- When each person last turned Marketing off. Browsing from before this time
-- no longer counts toward a group. Written only by the marketing-off route.
create table public.marketing_withdrawals (
  user_id      uuid primary key references public.users(id) on delete cascade,
  withdrawn_at timestamptz not null default now()
);
alter table public.marketing_withdrawals enable row level security;
revoke all on public.marketing_withdrawals from anon, authenticated;
grant select on public.marketing_withdrawals to authenticated;
create policy "admins read marketing_withdrawals" on public.marketing_withdrawals
  for select to authenticated using (public.is_admin());

-- Each email sent to a group, logged by an admin after sending, with the
-- opens and clicks typed in from GoHighLevel's report.
create table public.email_sends (
  id         bigint generated always as identity primary key,
  tag        text not null check (tag ~ '^interest-(genre|crew)-[a-z0-9-]{1,60}$'),
  campaign   text not null check (campaign ~ '^[a-z0-9-]{1,100}$'),
  sent_at    timestamptz not null,
  recipients integer check (recipients >= 0),
  opened     integer check (opened >= 0),
  clicked    integer check (clicked >= 0),
  note       text check (length(note) <= 500),
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.email_sends enable row level security;
revoke all on public.email_sends from anon, authenticated;
grant select, insert, update, delete on public.email_sends to authenticated;
create policy "admins read email_sends" on public.email_sends
  for select to authenticated using (public.is_admin());
create policy "admins log email_sends" on public.email_sends
  for insert to authenticated with check (public.is_admin());
create policy "admins edit email_sends" on public.email_sends
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admins remove email_sends" on public.email_sends
  for delete to authenticated using (public.is_admin());

-- Who should be in which group right now: one row per person per tag. If a
-- person qualifies both ways, the purchase row wins. Readers only (no admins or
-- employees), not banned, not deleted, with a GoHighLevel contact. Purchases
-- only: gifted and Book Club books are in user_library, not orders, so they
-- never count. Genres are combined for grouping here; books keep their genre.
create or replace function public.interest_groups_desired(p_user uuid default null)
returns table (user_id uuid, tag text, reason text, qualified_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  with people as (
    select u.id from public.users u
    where u.role = 'reader' and not coalesce(u.is_banned, false)
      and u.deleted_at is null and u.ghl_contact_id is not null
      and (p_user is null or u.id = p_user)
  ),
  genre_group as (
    select b.id as book_id,
           case b.genre
             when 'Self Help, Business & Money'                 then 'Self-Help'
             when 'Crime, Mystery, Thriller, Street Literature' then 'Crime'
             when 'Children & Young Readers'                    then 'Children'
             when 'Faith & Spirituality'                        then 'Spiritual'
             when 'Cooking, Food & Lifestyle'                   then 'Cooking'
             else b.genre
           end as grp
    from public.books b
    where b.product_type = 'book' and coalesce(b.genre, '') <> ''
  ),
  book_tag as (
    select book_id,
           'interest-genre-' || trim(both '-' from regexp_replace(lower(grp), '[^a-z0-9]+', '-', 'g')) as tag
    from genre_group
    union
    select book_id, 'interest-crew-' || crew_slug
    from public.book_characters
  ),
  bought as (
    select o.user_id, t.tag, 'purchase'::text as reason, min(o.placed_at) as qualified_at
    from public.orders o
    join public.order_items i on i.order_id = o.id
    join book_tag t on t.book_id = i.book_id
    where o.status in ('confirmed', 'fulfilled') and o.user_id in (select id from people)
    group by 1, 2
  ),
  viewed as (
    select e.user_id, t.tag, 'browsing'::text as reason, max(e.occurred_at) as qualified_at
    from public.analytics_events e
    join book_tag t on t.book_id = e.book_id
    left join public.marketing_withdrawals w on w.user_id = e.user_id
    where e.name = 'item_view' and e.linkable and e.user_id in (select id from people)
      and e.occurred_at > now() - interval '90 days'
      and (w.withdrawn_at is null or e.occurred_at > w.withdrawn_at)
    group by 1, 2
    having count(distinct e.book_id) >= 2
  )
  select * from bought
  union all
  select v.* from viewed v
  where not exists (select 1 from bought b where b.user_id = v.user_id and b.tag = v.tag)
$$;
revoke all on function public.interest_groups_desired(uuid) from public, anon, authenticated;
grant execute on function public.interest_groups_desired(uuid) to service_role;
```

**Notes:**
- "Kane's Book Selection" is written with a curly apostrophe, which becomes
  `interest-genre-kane-s-book-selection`. That's harmless, but if it stays a
  group it could get a nicer name in the lookup.

**Undo** (`supabase/proposed/interest_groups_undo.sql`, written with the
migration):

```sql
drop function if exists public.interest_groups_desired(uuid);
drop table if exists public.email_sends;
drop table if exists public.marketing_withdrawals;
drop table if exists public.interest_tag_blocks;
drop table if exists public.interest_tags;
drop table if exists public.book_characters;
```

**What the undo also does, and doesn't:**
- It deletes KD's character marks, the send log, the blocks and the withdrawal
  times, so back them up first if they've been filled in.
- It doesn't take tags off in GoHighLevel. To do that before undoing, empty
  every group and run `interest-sync`, or delete the `interest-…` tags in
  GoHighLevel.

## 7. Privacy wording to change

Lamont approves this wording. It goes on the live Privacy Policy page through
the page editor, the same way as last time, after saving a copy first. It must
be live before the first real run (step 9).

**A. New section after "Browsing on our site":**

> ### Interest groups and our emails
>
> We sort customers into interest groups by genre and by the crews of characters
> in Kane's books, so the emails we send are about books you're likely to want.
> You join a group when you buy a book in it. If you've said yes to
> **Marketing** and you're signed in, you can also join by looking at two or
> more different books in it within 90 days; a group you joined that way ends
> after 90 days without more browsing there, and straight away if you turn
> Marketing off.
>
> Your groups are saved as labels on your contact record in GoHighLevel, the
> service we use to send email. The labels name the genre or crew only, not the
> pages or books you looked at. A person at Kane's Komets reviews every email
> before it's sent. You can unsubscribe from our emails at any time with the
> link in each one. To be taken out of all interest groups, contact us through
> our Contact page.

**B. Two changes in "Browsing on our site":**

- "Turning a choice off stops any further recording; what was already recorded
  is kept." becomes:

  > Turning a choice off stops any further recording; what was already recorded
  > is kept. Turning Marketing off also takes you out of any interest group you
  > joined by browsing.

- "only Kane's Komets administrators can see it." becomes:

  > only Kane's Komets administrators can see it. Your interest groups, described
  > below, are also stored with GoHighLevel.

**C. Cookie banner:** the Marketing line ("…so we can tailor our emails and
offers. Turn it off any time…") already covers this, so it needs no change.

## 8. Still open

1. **"PTP" and "Kane's Book Selection":** are they interests? Lamont or KD will
   say. Until then they're computed like any genre, but no list is made for
   them.
2. **GoHighLevel workflows (question 8):** does any workflow start on any tag
   being added? Lamont checks before launch. It blocks the first real run, not
   the build.
