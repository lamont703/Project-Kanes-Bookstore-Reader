# Customer tracking: privacy wording (DRAFT, awaiting Lamont's approval)

Status: **draft, not live.** Lamont approves this wording (decided 2026-12-29; KD
doesn't need to). Tracking stays switched off until it is approved, published,
and the database change has run. See "Going live" at the end.

There are two pieces: the privacy policy section, and the cookie banner text.

---

## 1. Privacy policy: new section

To be added on the privacy policy page through the admin page editor
(Admin → Pages → Privacy Policy). The page content lives in the database, so
this is not a code change.

> ### Browsing on our site
>
> If you say yes to **Analytics** in your privacy choices, we record how you use
> our site: the pages you visit, the books and products you look at, what you
> search for and what you add to your cart. We also record the website or link
> that brought you here, the kind of device you're using (phone, tablet or
> computer) and your approximate location (city, region and country, worked out
> from your connection). We don't store your IP address. A cookie with a random
> ID lets us recognise your browser between visits. This browsing isn't linked
> to your account. We use it to improve the store.
>
> If you also say yes to **Marketing** and you're signed in, we save your
> browsing to your account, so we can understand what you're interested in and
> tailor our emails and offers. When you sign in, browsing recorded on that
> device after you said yes to Marketing is added to your account too.
>
> We record nothing optional until you say yes. If your browser sends a Global
> Privacy Control signal, Marketing starts off, and it's only turned on if you
> click **Accept all** or switch it on yourself.
>
> You can change your choices at any time with **Cookie settings** at the bottom
> of every page. Turning a choice off stops any further recording; what was
> already recorded is kept. To have your saved browsing deleted, contact us
> through our [Contact page](/contact) and we'll delete it.
>
> We keep this information until you ask us to delete it. We don't sell it or
> share it with advertisers. It's stored with our database provider, Supabase,
> and only Kane's Komets administrators can see it.

## 2. Cookie banner

This text is already in `components/consent/cookie-banner.tsx`, behind the
tracking switch. Visitors keep seeing today's wording until tracking is on.

| Where | Today (stays until tracking is on) | Draft (shows once tracking is on) |
|---|---|---|
| Intro | We use necessary cookies to run the site: sign-in, your cart and checkout. With your OK we'd also like to measure how the site is used and tailor what we send you. Nothing optional runs unless you turn it on. | We use necessary cookies to run the site: sign-in, your cart and checkout. With your OK we'd also like to record which pages, books and products you look at, to improve the store, and, if you're signed in, save that to your account so we can tailor what we send you. Nothing optional runs unless you turn it on. |
| Analytics | Counts visits and which pages, books and games people use, so we can improve the site. | Records the pages, books and products you look at, what you search for and what you add to your cart. Not linked to your account. Helps us improve the store. |
| Marketing | Uses what you browse to tailor our emails and offers. You can unsubscribe from emails at any time. | If you're signed in, saves what you browse to your account, including browsing on this device since you turned this on, so we can tailor our emails and offers. Turn it off any time; unsubscribe from emails any time. |
| Marketing, with Global Privacy Control | Off: your browser sends a Global Privacy Control signal, and we honour it. (Switch locked off.) | Your browser sends a Global Privacy Control signal, so this starts off. Turn it on only if you want your browsing saved to your account. (Switch can be turned on.) |

When tracking is switched on, everyone is asked again (the stored consent
version goes from 1 to 2), because a yes to today's wording never covered
saving browsing to an account.

## Points to check before approving

- **Global Privacy Control.** The decision (2026-12-29) is that clicking Accept
  counts even when the browser sends GPC. Some US state privacy laws treat GPC
  as a binding opt-out. The store doesn't sell or share this data, which is what
  those laws mainly target, but it's worth confirming with whoever advises the
  business before going live.
- **Keeping data indefinitely** is stated plainly above ("until you ask us to
  delete it"). If an archiving rule is decided later, this sentence changes.
- **Deletion requests** go through the Contact page; an admin then uses
  Admin → Users → ⋯ → Delete Browsing History.
- **Supabase** is named as where it's stored. Vercel (the host) sees requests in
  passing but keeps no copy of this tracking.

## Going live

1. Run `supabase/migrations/20261231000000_first_party_analytics.sql` (needs its own yes).
2. Approve this wording, then add section 1 to the privacy policy page and publish it.
3. Set `NEXT_PUBLIC_FIRST_PARTY_TRACKING=on` in the Vercel environment and redeploy.
   That one switch turns on recording, the new banner wording, the GPC
   behaviour, the re-ask and the real Insights numbers, all together.
