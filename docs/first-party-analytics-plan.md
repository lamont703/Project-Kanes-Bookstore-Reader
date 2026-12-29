# Kane's Bookstore — first-party analytics plan

> **As built, 2026-12-29 (staging, switched off).** Built from this plan with
> Lamont's answers of 2026-12-29, which override it where they differ:
> analytics consent records anonymously; marketing consent links a signed-in
> customer's browsing to their account, including same-device browsing recorded
> after that opt-in; turning consent off stops recording and keeps what was saved;
> data is kept indefinitely (no 13-month deletion job); an admin deletes one
> customer's browsing from Admin → Users; add-to-cart is tracked; clicking
> Accept counts even with Global Privacy Control; only admins see tracked data.
> Database: `supabase/migrations/20261231000000_first_party_analytics.sql` (not
> run). Switch: `NEXT_PUBLIC_FIRST_PARTY_TRACKING` (lib/analytics/config.ts).
> Wording awaiting approval: `docs/tracking-privacy-wording.md`. No daily summary
> table and no GoHighLevel segments yet.


Status: **proposal, nothing built.** Written 2026-12-14. Every database step below needs explicit go-ahead before it runs: there is no staging database, so a migration here is a change to production.

## 1. What this is for

Replace the Inner G agency pixel with tracking that belongs to Kane's Bookstore: events stored in the store's own Supabase project, tied to its own customers, books, products and orders. The aim is for KD to be able to answer questions like:

**Sales**
- How many visitors became buyers this week, and where did we lose the rest (product page → cart → checkout → paid)?
- Which books and More Funk products get looked at but not bought? Which ones sell from a single view?
- How many carts are abandoned, at what value, and at which step?
- How much revenue came from Instagram, from GoHighLevel emails, from Google, or from people typing the address in?
- Do dealer codes bring new customers, or discount people who would have bought anyway?

**Visitors**
- Where do visitors come from, what do they land on, how long do they stay, and what do they do next?
- Phone or desktop? Which cities and states?
- Who comes back, and how often?

**Book Club**
- How many people open the join form, where do they drop out, and how many finish?
- Who cancels, after how long, and who comes back (item 3, reactivation)?

**Reading and games**
- Which books do members actually read, and how far do they get?
- Which games get played, for how long, and do players go on to browse or buy?

**Customers (feeds item 5)**
- What genres and product categories each customer is interested in, so they can be grouped and emailed accordingly.

## 2. The main decisions

| Decision | Choice | Why |
|---|---|---|
| Where events are stored | New tables in the store's own Supabase project | So events can be joined to customers, orders, books and products, and the client owns its data. |
| How the browser sends them | A same-site endpoint, `POST /api/t` (a Next.js route on Vercel) | Same-site requests are blocked by ad-blockers far less often than third-party pixels. The route can also read the visitor's login cookie, so the signed-in customer is attached on the server rather than trusted from the browser. |
| Where purchases are recorded | On the server, in `stripe-webhook`, when Stripe confirms payment | A purchase recorded in the browser can be missed (tab closed, blocker) or faked. The webhook is the source of truth for money. The browser's checkout session ID is passed into the Stripe payment metadata, so each purchase joins back to the visit and traffic source it came from. |
| How visitors are identified | A random first-party visitor ID (1-year cookie) and a session ID (ends after 30 minutes idle), linked to `users.id` on sign-in or sign-up | Lets anonymous browsing before an account was created be attributed to that customer afterwards. |
| Personal data in events | No emails, names, phone numbers, addresses or payment details in event rows; only IDs | Keeps the events table out of scope for most privacy requests. Personal details stay in `users`, as they do today. |
| Consent | A cookie banner, and Global Privacy Control honoured, before any of this ships | See §7. |

## 3. What gets tracked

Every event carries: event name, time, visitor ID, session ID, customer ID (if signed in), page path, page type, and the properties listed. The server adds device type, browser, country, region and city (from Vercel's request headers; no IP address is stored), and drops traffic it recognises as bots.

### Every page
| Event | When | Properties |
|---|---|---|
| `session_start` | First event of a new session | landing page, referrer, UTM source / medium / campaign / content / term, GoHighLevel contact ID if the link carried one |
| `page_view` | Each page, including client-side navigation | page type (home, browse, book, product, morefunk, cart, checkout, book-club, read, game, account, info) |
| `page_engagement` | When the visitor leaves the page or hides the tab | time actively on the page, deepest scroll % |
| `cta_click` | Clicks on marked buttons and links (`data-track="…"`), e.g. Join The Club, banners, Play now | the button's name, the page section |
| `outbound_click` | Links to other sites (social media, etc.) | destination |

### Browsing and shopping
| Event | Hook point | Properties |
|---|---|---|
| `search` | `components/browse-filters.tsx` when the query changes | query, number of results |
| `filter` | same file, genre or sort change | genre, sort |
| `list_view` | `/browse`, `/morefunk` | list name, category, number of items shown |
| `item_click` | clicking a book or product card in a list | item ID, position in list, list name |
| `item_view` | `/book/[id]`, `/product/[id]` | item ID, product type (book / merch), genre or merch category, price, formats or sizes offered |
| `add_to_cart` | `context/cart-context.tsx` `addToCart` (line 63) | item ID, variant ID, format, size, price, quantity |
| `remove_from_cart` | `removeFromCart` (line 83) | same |
| `cart_view` | `/cart` | item count, cart value |
| `checkout_start` | `app/checkout/page.tsx` on load | item count, cart value, items |
| `dealer_code` | the dealer-code check (line ~154) | accepted / rejected (the code itself only if accepted) |
| `payment_submit` | before `process-checkout` is invoked (line ~230) | cart value, discount |
| `payment_error` | when the payment fails in the browser | error type (Stripe's code, no card details) |
| `purchase` **(server)** | `stripe-webhook` `handlePaymentSuccess` | order ID, revenue, discount, tax, shipping, items, dealer code, and the browser session ID from payment metadata |
| `payment_failed` **(server)** | `stripe-webhook` `handlePaymentFailure` | order ID, reason |

### Book Club
| Event | Hook point | Properties |
|---|---|---|
| `club_view` | `/book-club` | member status |
| `club_join_start` | `components/subscription-modal.tsx` opens | — |
| `club_join_step` | each step of the modal | step name (books, size, address, payment) |
| `club_join_complete` **(server)** | `stripe-webhook` `handleSubscriptionInitialSuccess` | — |
| `club_cancel` / `club_reactivate` | dashboard actions and `handleSubscriptionUpdate` | months as member |
| `club_payment_failed` **(server)** | `handleInvoiceFailure` | — |
| `discussion_view`, `discussion_post`, `event_rsvp` | premium pages | topic or event ID |

### Reading
| Event | Hook point | Properties |
|---|---|---|
| `read_open` | `app/read/[id]/page.tsx` load | book ID, resuming from page |
| `read_progress` | every 5 pages turned, and on leaving | book ID, furthest page, total pages, minutes read this session |
| `read_finish` | reaching the last page | book ID |

Page turns are summarised rather than sent one event per page, so a long reading session does not produce hundreds of rows.

### Games
| Event | Hook point | Properties |
|---|---|---|
| `game_start` | Start / Play again in each game | game, mode (e.g. solitaire draw 1 or 3) |
| `game_level` | Snaked Out and Keys to Bricks level-ups | game, level |
| `game_end` | game over, a solitaire win, or leaving mid-game | game, result (won / lost / abandoned), score, level, lines or moves, duration |
| `game_then_shop` | derived in reporting, not sent | sessions where a game was played and then a book or product was viewed or bought |

### Accounts and contact
| Event | Hook point | Properties |
|---|---|---|
| `sign_up`, `login`, `logout` | `app/login/page.tsx` and the auth context | method; on sign-up and login the visitor ID is linked to the customer |
| `contact_submit` | contact form | topic only, no message text |

## 4. Where it is stored

New migration (needs approval), roughly:

- **`analytics_visitors`**: visitor ID, first seen, last seen, linked customer ID (nullable), first-touch source / medium / campaign, GoHighLevel contact ID.
- **`analytics_sessions`**: session ID, visitor ID, customer ID, start and end, landing page, referrer, UTM fields, device, browser, country / region / city, page count, `converted` flag and revenue (filled in by the purchase event).
- **`analytics_events`**: ID, time, event name, session ID, visitor ID, customer ID, path, page type, `item_id` and `order_id` columns (indexed, for joins to `books` and `orders`), and a `props` JSON column for everything else.
- **`analytics_daily`**: one row per day × page type / item / source with counts and revenue, built nightly. Reports read this, so they stay fast as raw events grow.

Rules:
- **Row-level security:** nobody reads or writes these tables from the browser. Inserts go through the service role in `/api/t` and `stripe-webhook`. Admins read them through the admin pages. Employees get no access unless decided otherwise.
- **Retention:** raw events kept for 13 months (a year-on-year comparison), then deleted by a scheduled job. Daily summaries are kept indefinitely.
- **Account deletion:** when a customer is deleted, their visitor rows are unlinked and their events lose the customer ID, so history stays as anonymous counts.
- **Volume:** at an estimated 1,000 visitors a day and ~30 events each, that's ~30,000 rows a day, ~11 million a year. Postgres handles that comfortably with the indexes above. Check actual traffic in Vercel Analytics before sizing anything further.

## 5. How events get from the browser to the database

1. **`lib/analytics/track.ts`** (browser): `track(event, props)` adds events to a queue, sends them in batches every few seconds, and on leaving the page uses `navigator.sendBeacon` so the last events aren't lost. It does nothing until consent allows it.
2. **`components/analytics-provider.tsx`**, mounted in the root layout: records page views on every navigation, session start with UTMs, engagement, and `data-track` clicks.
3. **`app/api/t/route.ts`** (server):
   - checks each event against an allowlist of event names and properties, and rejects anything else
   - attaches the signed-in customer from the cookie
   - adds device and location from Vercel's headers
   - filters bots and rate-limits each visitor
   - inserts with the admin client, and returns quickly whatever happens, so tracking can never break a page
4. **Server-side helper for Edge Functions** (`supabase/functions/_shared/analytics.ts`): writes `purchase`, the Book Club events and payment failures directly from `stripe-webhook`. Each function's live bundle has to be redeployed for this; see the edge-function deploy notes.
5. **`process-checkout`** gets the session and visitor ID from the checkout page and puts them in the Stripe payment metadata, which is how revenue gets credited to the session and its traffic source.

## 6. Reports for KD

A new **Insights** section in the admin area, admins only, built on the daily summaries:

1. **Overview:** visitors, sessions, orders, revenue, conversion rate, average order value; this week compared with last.
2. **Traffic sources:** visitors, orders and revenue by source and campaign (Instagram, GoHighLevel emails, Google, direct, etc.).
3. **Sales funnel:** product view → add to cart → checkout → paid, with the drop-off at each step and abandoned cart value.
4. **Products:** for each book and More Funk product, views, adds to cart, purchases, conversion %, and revenue. This shows what to promote, re-price or drop.
5. **Book Club:** join form opened → completed, cancellations, reactivations, failed payments, members by month joined.
6. **Reading:** opens, how far readers get, and finish rate per book.
7. **Games:** plays, average time and score per game, and how many players went on to shop.
8. **Customers:** each customer's interests (top genres and categories viewed or bought), last visit and lifetime spend. This becomes the base for item 5's segments and GoHighLevel tags.

A weekly summary email to KD can come later, once the numbers have been checked against Stripe.

## 7. Consent and privacy

- **Cookie banner** on first visit: essential cookies (login, cart) are always on; analytics can be turned off. Global Privacy Control and Do Not Track are treated as "off".
- Whether analytics should be **on by default with an opt-out**, or **off until the visitor opts in**, is a legal decision for KD to confirm with whoever advises him. It depends on where customers are and the state laws that apply. The code will support either with a one-line setting.
- **Privacy policy:** it lives in the page editor (`getPublishedBlocks`), so it can be updated without code. It needs a section on what is collected, why, how long it's kept, and how to opt out.
- **Marketing emails** keep going through GoHighLevel, which already handles unsubscribes. Analytics data is only used to choose who gets which message.

## 8. Switching over from the agency pixel

1. Build and ship the new tracker with the agency pixel still running.
2. **Run both for two weeks** and compare daily page views and sessions. They should be close, though the new tracker will usually count more because it's blocked less.
3. Check that nothing still depends on the agency pixel: agency dashboards, reports sent to KD, GoHighLevel attribution.
4. **Remove the agency pixel**: delete the `<Script>` in `app/layout.tsx` (lines 46–50). This is a one-line change.
5. **Optional:** export Kane's history from the agency project (client ID `34ead9f2-…`) and import it into the new tables, so the reports don't start from zero.

## 9. Build phases

| Phase | Work | Touches the live database? |
|---|---|---|
| 1 | Consent banner and privacy-policy wording | No |
| 2 | Tables, indexes, RLS and retention job (migration) | **Yes, needs approval** |
| 3 | `/api/t`, `track.ts`, page views, sessions, UTMs and engagement | Writes events only |
| 4 | Shopping, Book Club, reading, games and account events in the browser | Writes events only |
| 5 | Server-side `purchase` and Book Club events in `stripe-webhook` and `process-checkout`, plus Edge Function redeploys | **Yes, changes the live payment functions; needs approval** |
| 6 | Two-week parallel run, then remove the agency pixel | No |
| 7 | Insights admin pages and the nightly daily summary | Reads only (plus the summary job) |
| 8 | Interest segments and GoHighLevel tags (item 5 proper) | Yes, new tables; needs approval |

Phases 1–4 give KD traffic, funnel and product numbers. Phase 5 adds trustworthy revenue attribution. Phase 7 is when he can see it all himself.

## 10. Decisions needed

1. **Lamont:** keep the agency pixel running for agency reporting after the switch-over, or remove it entirely?
2. **Lamont and KD:** agree the customer data belongs to Kane's Bookstore, and whether to import the agency pixel's history for Kane's.
3. **KD (with legal advice):** analytics on by default with an opt-out, or off until visitors opt in?
4. **KD:** which of the reports in §6 matter most. That decides the order of phase 7.
5. **Lamont:** should employees (the catalogue-only role) see any of the Insights pages?
