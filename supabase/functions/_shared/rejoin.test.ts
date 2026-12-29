/// <reference lib="deno.ns" />
// deno test supabase/functions/_shared/rejoin.test.ts
//
// Exercises the rejoin rules against an in-memory Stripe. No network, no keys:
// it never touches Stripe or the database. The fake mirrors the real API where
// it matters for safety — voiding a paid invoice throws, cancelling a cancelled
// subscription throws, and an idempotency key returns the first result.

import { assertEquals, assert } from 'jsr:@std/assert@1'
import { rejoin, type StripeLike, type StripeSubscription, type StripeInvoice, type StripePaymentIntent, type SubscriptionRow } from './rejoin.ts'

const PRICE = 'price_monthly_399'
const USER = 'user-1'
const CUSTOMER = 'cus_1'

interface FakeOpts {
    /** Trips the race: this invoice is collected by Stripe's retry right before we void it. */
    paidJustBeforeVoid?: string
    /** Customer credit settles the new invoice without a card. */
    creditBalance?: boolean
    /** The price (wrongly) starts a trial. */
    trialPrice?: boolean
}

function fakeStripe(opts: FakeOpts = {}) {
    const subs = new Map<string, StripeSubscription & { customer: string }>()
    const invoices = new Map<string, StripeInvoice>()
    const intents: StripePaymentIntent[] = []
    const idem = new Map<string, string>()
    const log: string[] = []
    let n = 0

    const withInvoice = (s: StripeSubscription & { customer: string }) => {
        const inv = [...invoices.values()].filter((i) => i.subscription === s.id).at(-1)
        return { ...s, latest_invoice: inv ?? null }
    }

    const stripe: StripeLike = {
        subscriptions: {
            async list({ customer }) {
                return { data: [...subs.values()].filter((s) => s.customer === customer).map(withInvoice) }
            },
            async retrieve(id) {
                const s = subs.get(id)
                if (!s) throw new Error('resource_missing')
                return withInvoice(s)
            },
            async create(params, options) {
                const key = options?.idempotencyKey
                if (key && idem.has(key)) {
                    log.push(`create(idempotent replay ${idem.get(key)})`)
                    return withInvoice(subs.get(idem.get(key)!)!)
                }
                const id = `sub_new_${++n}`
                const items = { data: (params.items as Array<{ price: string }>).map((i) => ({ price: { id: i.price } })) }
                const status = opts.trialPrice ? 'trialing' : opts.creditBalance ? 'active' : 'incomplete'
                subs.set(id, { id, customer: params.customer as string, status, cancel_at_period_end: false, metadata: { ...(params.metadata as Record<string, string>) }, items })
                const pi: StripePaymentIntent = { id: `pi_${id}`, status: 'requires_payment_method', amount: 399, client_secret: `secret_${id}` }
                invoices.set(`in_${id}`, {
                    id: `in_${id}`, subscription: id, billing_reason: 'subscription_create',
                    amount_due: opts.trialPrice ? 0 : 399,
                    status: opts.creditBalance || opts.trialPrice ? 'paid' : 'open',
                    payment_intent: opts.creditBalance || opts.trialPrice ? null : pi,
                })
                if (key) idem.set(key, id)
                log.push(`create ${id} ${JSON.stringify({ trial: params.trial_period_days ?? params.trial_end ?? null, behavior: params.payment_behavior })}`)
                return withInvoice(subs.get(id)!)
            },
            async update(id, params) {
                const s = subs.get(id)!
                if (params.metadata) s.metadata = params.metadata as Record<string, string>
                log.push(`update ${id}`)
                return withInvoice(s)
            },
            async cancel(id) {
                const s = subs.get(id)!
                if (s.status === 'canceled') throw new Error('already canceled')
                s.status = 'canceled'
                log.push(`cancel ${id}`)
                return withInvoice(s)
            },
        },
        invoices: {
            async list({ subscription }) {
                return { data: [...invoices.values()].filter((i) => i.subscription === subscription) }
            },
            async voidInvoice(id) {
                const inv = invoices.get(id)!
                if (opts.paidJustBeforeVoid === id) {
                    // Stripe's Smart Retry collected it a moment ago.
                    inv.status = 'paid'
                    subs.get(inv.subscription!)!.status = 'active'
                }
                if (inv.status === 'paid') throw new Error('You can only void open invoices')
                inv.status = 'void'
                log.push(`void ${id}`)
                return inv
            },
            async del(id) {
                invoices.delete(id)
                log.push(`delete-draft ${id}`)
                return {}
            },
        },
        paymentIntents: {
            async list() { return { data: intents } },
        },
    }

    return {
        stripe, log,
        addSub(id: string, status: string, extra: Partial<StripeSubscription> = {}) {
            subs.set(id, { id, customer: CUSTOMER, status, cancel_at_period_end: false, metadata: { user_id: USER }, items: { data: [{ price: { id: PRICE } }] }, ...extra })
        },
        addInvoice(id: string, sub: string, status: StripeInvoice['status'], amount = 399) {
            invoices.set(id, { id, subscription: sub, status, amount_due: amount })
        },
        addIntent(pi: StripePaymentIntent) { intents.push(pi) },
        /** Subscriptions that can still bill or grant access. */
        live() { return [...subs.values()].filter((s) => !['canceled', 'incomplete_expired'].includes(s.status)) },
        collectibleInvoices() { return [...invoices.values()].filter((i) => i.status === 'open' || i.status === 'draft') },
        subs, invoices,
    }
}

const paidRow = (over: Partial<SubscriptionRow> = {}): SubscriptionRow =>
    ({ plan: 'premium', status: 'cancelled', stripe_subscription_id: 'sub_old', initial_fee_paid: 49.99, ...over })

function run(f: ReturnType<typeof fakeStripe>, row: SubscriptionRow | null, now = 1_000_000) {
    const writes: Record<string, unknown>[] = []
    const result = rejoin({ stripe: f.stripe, userId: USER, customerId: CUSTOMER, row, priceId: PRICE, saveRow: async (x) => { writes.push(x) }, now: () => now })
    return { result, writes }
}

Deno.test('never paid the $49.99 → refused, nothing created', async () => {
    const f = fakeStripe()
    const { result, writes } = run(f, { plan: 'free', status: 'active', stripe_subscription_id: null, initial_fee_paid: null })
    const r = await result
    assertEquals(r.kind === 'error' && r.code, 'NOT_ELIGIBLE')
    assertEquals(f.subs.size, 0)
    assertEquals(writes.length, 0)
})

Deno.test('a $49.99 that only Stripe recorded still counts', async () => {
    const f = fakeStripe()
    f.addIntent({ id: 'pi_join', status: 'succeeded', amount: 4999, client_secret: null, metadata: { type: 'subscription_initial', user_id: USER } })
    const { result, writes } = run(f, { plan: 'free', status: 'active', stripe_subscription_id: null, initial_fee_paid: null })
    const r = await result
    assertEquals(r.kind, 'payment_required')
    assertEquals(writes.at(-1)!.initial_fee_paid, 49.99)
})

Deno.test("someone else's $49.99 does not count", async () => {
    const f = fakeStripe()
    f.addIntent({ id: 'pi_other', status: 'succeeded', amount: 4999, client_secret: null, metadata: { type: 'subscription_initial', user_id: 'someone-else' } })
    const r = await run(f, { plan: 'free', status: 'active', stripe_subscription_id: null, initial_fee_paid: null }).result
    assertEquals(r.kind === 'error' && r.code, 'NOT_ELIGIBLE')
})

Deno.test('cancelled member → one new $3.99 subscription, charged now, no trial, no access yet', async () => {
    const f = fakeStripe()
    f.addSub('sub_old', 'canceled')
    const { result, writes } = run(f, paidRow())
    const r = await result
    assert(r.kind === 'payment_required')
    assertEquals(r.amount, 399)
    assertEquals(f.live().length, 1)
    assertEquals(f.live()[0].metadata.kind, 'rejoin')
    assert(f.log.some((l) => l.includes('"trial":null') && l.includes('default_incomplete')), f.log.join('\n'))
    // Points at the new subscription but grants nothing until the webhook sees the payment.
    assertEquals(writes.at(-1)!.stripe_subscription_id, r.subscriptionId)
    assertEquals(writes.at(-1)!.status, 'expired')
    assertEquals(writes.at(-1)!.plan, 'premium')
})

Deno.test('past-due member → old invoice voided and old subscription cancelled BEFORE the new one exists', async () => {
    const f = fakeStripe()
    f.addSub('sub_old', 'past_due')
    f.addInvoice('in_old', 'sub_old', 'open')
    const r = await run(f, paidRow({ status: 'past_due' })).result
    assert(r.kind === 'payment_required')
    assertEquals(f.invoices.get('in_old')!.status, 'void')
    assertEquals(f.subs.get('sub_old')!.status, 'canceled')
    assertEquals(f.subs.get('sub_old')!.metadata.superseded_by_rejoin, 'true')
    const order = f.log.map((l) => l.split(' ')[0])
    assert(order.indexOf('void') < order.indexOf('cancel') && order.indexOf('cancel') < order.indexOf('create'), f.log.join('\n'))
    assertEquals(f.live().length, 1)
    // The only thing left that could take money is the new $3.99.
    assertEquals(f.collectibleInvoices().map((i) => i.amount_due), [399])
})

Deno.test('unpaid for months → every old invoice voided, drafts deleted, one $3.99 owed in total', async () => {
    const f = fakeStripe()
    f.addSub('sub_old', 'unpaid')
    f.addInvoice('in_m1', 'sub_old', 'open')
    f.addInvoice('in_m2', 'sub_old', 'uncollectible')
    f.addInvoice('in_m3', 'sub_old', 'open')
    f.addInvoice('in_next', 'sub_old', 'draft')
    const r = await run(f, paidRow({ status: 'past_due' })).result
    assert(r.kind === 'payment_required')
    assertEquals(f.collectibleInvoices().map((i) => i.amount_due), [399])
    assertEquals(f.live().length, 1)
})

Deno.test("Stripe's retry collects the old invoice mid-rejoin → stop: no new subscription, old one kept", async () => {
    const f = fakeStripe({ paidJustBeforeVoid: 'in_old' })
    f.addSub('sub_old', 'past_due')
    f.addInvoice('in_old', 'sub_old', 'open')
    const { result, writes } = run(f, paidRow({ status: 'past_due' }))
    const r = await result
    assertEquals(r.kind === 'error' && r.code, 'ALREADY_ACTIVE')
    assertEquals(f.subs.get('sub_old')!.status, 'active')
    assertEquals([...f.subs.keys()], ['sub_old'])
    assertEquals(writes.at(-1)!.status, 'active')
})

Deno.test('clicking Rejoin twice → the same subscription and the same payment, not two', async () => {
    const f = fakeStripe()
    f.addSub('sub_old', 'canceled')
    const first = await run(f, paidRow()).result
    const second = await run(f, paidRow(), 5_000_000).result // later, outside the idempotency window
    assert(first.kind === 'payment_required' && second.kind === 'payment_required')
    assertEquals(second.subscriptionId, first.subscriptionId)
    assertEquals(second.clientSecret, first.clientSecret)
    assertEquals(second.reused, true)
    assertEquals(f.live().length, 1)
})

Deno.test('two requests at the same instant → the idempotency key yields one subscription', async () => {
    const f = fakeStripe()
    f.addSub('sub_old', 'canceled')
    const [a, b] = await Promise.all([run(f, paidRow()).result, run(f, paidRow()).result])
    assert(a.kind === 'payment_required' && b.kind === 'payment_required')
    assertEquals(a.subscriptionId, b.subscriptionId)
    assertEquals(f.live().length, 1)
})

Deno.test('already active → refused, nothing charged', async () => {
    const f = fakeStripe()
    f.addSub('sub_old', 'active')
    const r = await run(f, paidRow({ status: 'active' })).result
    assertEquals(r.kind === 'error' && r.code, 'ALREADY_ACTIVE')
    assertEquals(f.subs.size, 1)
})

Deno.test('cancelled but the paid month is still running → refused; resume instead', async () => {
    const f = fakeStripe()
    f.addSub('sub_old', 'active', { cancel_at_period_end: true })
    const r = await run(f, paidRow({ status: 'active' })).result
    assertEquals(r.kind === 'error' && r.code, 'PENDING_CANCELLATION')
    assertEquals(f.subs.get('sub_old')!.status, 'active')
    assertEquals(f.subs.size, 1)
})

Deno.test('database says cancelled, Stripe says active (missed webhook) → refused and the row is corrected', async () => {
    const f = fakeStripe()
    f.addSub('sub_old', 'active')
    const { result, writes } = run(f, paidRow({ status: 'cancelled' }))
    const r = await result
    assertEquals(r.kind === 'error' && r.code, 'ALREADY_ACTIVE')
    assertEquals(writes.at(-1)!.status, 'active')
    assertEquals(f.subs.size, 1)
})

Deno.test('account credit pays the $3.99 → active straight away', async () => {
    const f = fakeStripe({ creditBalance: true })
    const { result, writes } = run(f, paidRow())
    const r = await result
    assertEquals(r.kind, 'paid')
    assertEquals(writes.at(-1)!.status, 'active')
})

Deno.test('a price that starts a trial → refused, and the trial subscription is cancelled', async () => {
    const f = fakeStripe({ trialPrice: true })
    const { result, writes } = run(f, paidRow())
    const r = await result
    assertEquals(r.kind === 'error' && r.code, 'MISCONFIGURED')
    assertEquals(f.live().length, 0)
    assert(!writes.some((w) => w.status === 'active'))
})

Deno.test('a product id instead of a price id → refused before touching Stripe', async () => {
    const f = fakeStripe()
    const r = await rejoin({ stripe: f.stripe, userId: USER, customerId: CUSTOMER, row: paidRow(), priceId: 'prod_123', saveRow: async () => {} })
    assertEquals(r.kind === 'error' && r.code, 'MISCONFIGURED')
    assertEquals(f.log.length, 0)
})

Deno.test("another member's subscription on a shared customer is left alone", async () => {
    const f = fakeStripe()
    f.addSub('sub_theirs', 'past_due', { metadata: { user_id: 'someone-else' } })
    f.addInvoice('in_theirs', 'sub_theirs', 'open')
    const r = await run(f, paidRow()).result
    assert(r.kind === 'payment_required')
    assertEquals(f.subs.get('sub_theirs')!.status, 'past_due')
    assertEquals(f.invoices.get('in_theirs')!.status, 'open')
})
