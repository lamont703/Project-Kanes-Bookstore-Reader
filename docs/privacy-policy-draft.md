# Privacy Policy: draft update

> **DRAFT. NOT LEGAL ADVICE. Have someone qualified review this before it is published.**
> Which privacy laws apply (for example Georgia, California's CCPA/CPRA, other US state laws, or GDPR for EU visitors) depends on where customers are, revenue and how much data is handled. That determination, and the final wording, belong to a qualified reviewer.
>
> Items in `[BRACKETS]` are placeholders for KD to fill in. Do not publish with any of them left in.

## Where the live policy lives

The live policy is **not in the code**. It is stored in the database as an editable page (slug `privacy-policy`) and edited from **Admin → Pages**. `app/(marketing)/privacy-policy/page.tsx` only displays it. To publish this update, paste the reviewed text into that editor. No code change or deploy is needed.

The live policy is dated **December 02, 2024**. It has three problems:
1. It says browser type, IP address and browsing activity are "non-personal". Most modern privacy laws treat them as personal.
2. It describes cookies as something you turn off in your browser. The site now asks for opt-in consent.
3. It names shipping providers as the only third parties. Stripe, Supabase, GoHighLevel and Vercel also handle customer data.

The sections below replace or add to the live text. Sections not listed (Third-Party Links, Changes to This Policy) can stay as they are.

---

**Effective Date:** [DATE PUBLISHED]

Welcome to Kane's Bookstore. This Privacy Policy explains what information we collect when you visit www.kanesbookstore.com and our Komet Book Club site at [BOOK CLUB DOMAIN], how we use it, who we share it with, and the choices you have.

## Information We Collect

### Information you give us
- **Account details:** name, email address, password (stored by our sign-in provider in protected, encrypted form; we never see it), and phone number if you provide it.
- **Orders:** shipping and billing address, the items you buy (books, e-books, Komet Cards, More Funk merchandise) and order history. Card details are entered directly with our payment processor, Stripe. We do not receive or store your full card number.
- **Komet Book Club membership:** your membership status, enrollment and renewal dates, and payment status. If you join discussions or RSVP to events, we keep what you post and your RSVPs.
- **Messages:** anything you send us through our contact form, by email or by text.
- **Dealer program:** if you are a Kane Dealer, your dealer code and the sales made with it.

### Information collected as you use the site
- **Reading activity:** for e-books you own, your reading progress, bookmarks, highlights and reader settings, so you can pick up where you left off on any device.
- **Games:** the Komet Arcade games can be played without an account. High scores are kept only in your own browser. *(Planned:)* If you sign in to submit a score to a public leaderboard, we will store your score and display **only your username** publicly.
- **Site activity (only with your consent):** if you allow analytics, we collect information such as pages, books, products and games viewed, searches made on our site (including searches for items we don't carry), the referring website, device and browser type, approximate location derived from your IP address, and the date and time of visits. If you allow marketing, we use your browsing interests to tailor our emails and offers. We do not collect this until you opt in.
- **Necessary technical information:** our hosting and security providers process IP addresses and request logs to deliver the site, prevent fraud and keep it secure. This happens whether or not you opt in to analytics, because the site cannot run without it.

## Cookies and Your Choices

We use a small number of **necessary** cookies and similar browser storage that the site needs to work: keeping you signed in, remembering your cart, completing checkout, security, and remembering your privacy choice. These cannot be switched off without breaking the site.

**Optional** cookies and tracking are **off until you turn them on**:
- **Analytics:** helps us understand how the site is used so we can improve it.
- **Marketing:** lets us tailor emails and offers to the books, products and games you're interested in.

When you first visit, a banner asks for your choice. You can accept all, reject all optional tracking (just as easily), or choose by category. You can change your mind at any time with the **Cookie settings** link at the bottom of every page. We ask again about every six months, or sooner if what we collect changes.

**Global Privacy Control:** if your browser sends a Global Privacy Control (GPC) signal, we treat it as an opt-out of marketing and of any sale or sharing of your personal information, and we honor it automatically.

## How We Use Your Information

- To process orders, deliver e-books, ship products and provide customer service.
- To run your Komet Book Club membership, including billing, reactivation and member-only content.
- To sync your reading progress, bookmarks and highlights across devices.
- To send you account and order messages (receipts, password resets, membership notices). These are not marketing, and you'll get them even if you unsubscribe from marketing.
- **With your consent**, to send marketing emails about new books, events, the Book Club and promotions, including emails tailored to what you've shown interest in on our site. Every marketing email has an **unsubscribe** link, and texts can be stopped by replying **STOP**.
- **With your consent**, to measure and improve the site through internal business reports (traffic, sales trends, popular books and products, game activity).
- To pay Kane Dealers their commissions and track referral performance.
- To keep the site secure, prevent fraud, and meet legal, tax and accounting obligations.

## How We Share Your Information

**We do not sell your personal information.** [REVIEWER: confirm this, and whether interest-based email counts as "sharing" under any law that applies.] We share information only with service providers that help us run the business, and only for the services they provide to us:

| Provider | What they do for us |
|---|---|
| **Stripe** | Payment processing for orders and Book Club memberships |
| **Supabase** | Our database, user accounts and sign-in, and file storage |
| **GoHighLevel** | Our customer contact records and email and text messaging, including marketing you've agreed to |
| **Vercel** | Website hosting and, if you allow analytics, site usage analytics |
| **[SHIPPING CARRIERS]** | Delivering physical orders |

We may also disclose information if required by law, to protect our rights, property or safety or that of others, or as part of a sale or transfer of our business.

## How Long We Keep Information

- **Account, order and membership records:** while your account is open, then as long as needed for tax, accounting and legal purposes [REVIEWER: set period, e.g. 7 years for financial records].
- **Reading progress, bookmarks and highlights:** while your account is open.
- **Site activity (analytics):** [RETENTION PERIOD, e.g. 25 months], then deleted or anonymized.
- **Marketing records:** until you unsubscribe or ask us to delete them. We keep a record of the unsubscribe so we don't contact you again.
- **Leaderboard scores (planned):** while your account is open, unless you ask us to remove them.

## Your Rights

Depending on where you live, you may have the right to:
- Access the personal information we hold about you, and get a copy of it.
- Correct inaccurate information.
- Delete your information, subject to records we must keep by law.
- Opt out of marketing emails (unsubscribe link) and texts (reply STOP).
- Opt out of the sale or sharing of personal information and of targeted advertising (we honor Global Privacy Control).
- Withdraw consent for optional cookies at any time through **Cookie settings**.
- Not be treated differently for exercising these rights.

To make a request, contact us at [PRIVACY EMAIL]. We may need to verify your identity before acting on it, and we will respond within [RESPONSE PERIOD, e.g. 45 days]. [REVIEWER: add an appeal process if a state law requires one.]

## Children's Privacy

Our website is not intended for children under 13, and we do not knowingly collect personal information from children under 13. That includes game leaderboards, which require an account. If we learn we have collected such information, we will delete it promptly. If you believe a child has given us information, contact us at [PRIVACY EMAIL].

[REVIEWER: the arcade games and characters may appeal to younger visitors. Confirm whether the under-13 position is appropriate, or whether COPPA measures are needed.]

## How We Protect Your Information

We use industry-standard safeguards: encrypted connections (HTTPS), access controls that limit staff to the data their role requires, and payment handling by a PCI-compliant processor. No method of transmission or storage is completely secure, so we cannot guarantee absolute security.

## Contact Us

Kane's Bookstore
Email: [PRIVACY EMAIL]
Phone: [PHONE]
Mailing address: [BUSINESS MAILING ADDRESS]

---

## Notes for KD and the reviewer (not for publishing)

- **The live policy and the website footer give different locations.** The policy says Austell, GA; the footer says Atlanta, GA. Pick one.
- **Leaderboards are not built yet.** Keep the "(Planned)" wording, or drop that paragraph until they launch.
- **What the consent banner controls today:** only Vercel Analytics. It now loads only after a visitor opts in to analytics. Nothing marketing-related runs on the site yet. The agency tracking pixel was removed earlier. The marketing category is in place for the first-party tracker and interest segments described in `docs/first-party-analytics-plan.md`.
- **The consent cookie is per host.** A visitor who chooses on www is asked again on the Book Club host.
