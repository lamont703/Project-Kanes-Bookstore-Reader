/**
 * Book Club rejoining — the rules, kept apart from HTTP and from the Stripe SDK
 * so they can be tested against a fake (rejoin.test.ts).
 *
 * KD's decision (section 3 of the December request):
 *   - Anyone who has paid the $49.99 enrollment fee may rejoin for $3.99,
 *     whether they cancelled or a payment failed. No time limit.
 *   - One $3.99 charge restarts the membership: nothing is owed for the gap and
 *     there is no new $49.99 and no new 30-day trial.
 *   - Same account. Access returns when that payment succeeds — which is the
 *     webhook flipping the row to 'active', never this code.
 *
 * The two things that must never happen:
 *   1. Two live subscriptions for one member.
 *   2. Two charges — in particular the OLD subscription's unpaid invoice being
 *      retried by Stripe after the member has paid the new $3.99.
 *
 * So, in this order:
 *   a. Ask Stripe (not the database, whose dates have drifted) what the member
 *      actually has.
 *   b. Something live and paid → refuse; they are already a member.
 *   c. A rejoin we started earlier and that is still waiting for payment →
 *      hand back the same payment, never a second subscription.
 *   d. A past_due / unpaid / paused / stray incomplete subscription → void its
 *      open invoices and delete its drafts FIRST, then cancel it. Voiding first
 *      matters: if Stripe's retry happened to collect in the meantime, the void
 *      fails, the member is paid up again, and we stop without cancelling.
 *   e. Only then create the new subscription, charged now.
 *   f. Point the member's row at the new subscription, still without access.
 */

/** The member's row in user_subscriptions (only the columns this reads). */
export interface SubscriptionRow {
    plan: string | null
    status: string | null
    stripe_subscription_id: string | null
    initial_fee_paid: number | string | null
}

/** The few Stripe shapes this needs. Field names match the Stripe API. */
export interface StripeInvoice {
    id: string
    status: 'draft' | 'open' | 'paid' | 'uncollectible' | 'void'
    amount_due: number
    subscription?: string | null
    billing_reason?: string | null
    payment_intent?: StripePaymentIntent | string | null
}

export interface StripePaymentIntent {
    id: string
    status: string
    amount: number
    client_secret: string | null
    metadata?: Record<string, string>
}

export interface StripeSubscription {
    id: string
    status: string
    cancel_at_period_end: boolean
    metadata: Record<string, string>
    items: { data: Array<{ price: { id: string } }> }
    latest_invoice?: StripeInvoice | string | null
}

/** The subset of the Stripe SDK used here — the real client satisfies it. */
export interface StripeLike {
    subscriptions: {
        list(params: Record<string, unknown>): Promise<{ data: StripeSubscription[] }>
        retrieve(id: string, params?: Record<string, unknown>): Promise<StripeSubscription>
        create(params: Record<string, unknown>, options?: { idempotencyKey?: string }): Promise<StripeSubscription>
        update(id: string, params: Record<string, unknown>): Promise<StripeSubscription>
        cancel(id: string, params?: Record<string, unknown>): Promise<StripeSubscription>
    }
    invoices: {
        list(params: Record<string, unknown>): Promise<{ data: StripeInvoice[] }>
        voidInvoice(id: string): Promise<StripeInvoice>
        del(id: string): Promise<unknown>
    }
    paymentIntents: {
        list(params: Record<string, unknown>): Promise<{ data: StripePaymentIntent[] }>
    }
}

export const ENROLLMENT_FEE_CENTS = 4999
export const MONTHLY_CENTS = 399

/** Subscriptions that are finished and can never bill again. */
const DEAD = new Set(['canceled', 'incomplete_expired'])
/** Paid up. */
const LIVE = new Set(['active', 'trialing'])

export type RejoinResult =
    | { kind: 'payment_required'; subscriptionId: string; clientSecret: string; amount: number; reused: boolean }
    /** The first invoice was settled without a card (e.g. account credit). */
    | { kind: 'paid'; subscriptionId: string }
    | { kind: 'error'; status: number; code: RejoinErrorCode; message: string }

export type RejoinErrorCode =
    | 'NOT_ELIGIBLE'
    | 'ALREADY_ACTIVE'
    | 'PENDING_CANCELLATION'
    | 'PAYMENT_PROCESSING'
    | 'MISCONFIGURED'

const err = (status: number, code: RejoinErrorCode, message: string): RejoinResult =>
    ({ kind: 'error', status, code, message })

/** Is this subscription the Book Club one (and this member's)? */
export function isClubSubscription(sub: StripeSubscription, userId: string, priceId: string): boolean {
    if (sub.metadata?.user_id && sub.metadata.user_id !== userId) return false
    return sub.metadata?.user_id === userId || sub.items.data.some((i) => i.price.id === priceId)
}

/**
 * Has this member paid the $49.99? The database records it (initial_fee_paid),
 * but only when the webhook also managed to create the $3.99 subscription — so a
 * succeeded enrollment PaymentIntent in Stripe counts too.
 */
export async function hasPaidEnrollment(
    stripe: StripeLike,
    row: SubscriptionRow | null,
    customerId: string | null,
    userId: string,
): Promise<{ paid: boolean; source: 'database' | 'stripe' | null }> {
    if (row?.initial_fee_paid != null && Number(row.initial_fee_paid) > 0) {
        return { paid: true, source: 'database' }
    }
    if (!customerId) return { paid: false, source: null }

    const { data } = await stripe.paymentIntents.list({ customer: customerId, limit: 100 })
    const paid = data.some((pi) =>
        pi.status === 'succeeded' &&
        pi.amount >= ENROLLMENT_FEE_CENTS &&
        pi.metadata?.type === 'subscription_initial' &&
        pi.metadata?.user_id === userId
    )
    return { paid, source: paid ? 'stripe' : null }
}

/** The member's club subscriptions in Stripe that could still bill. */
export async function liveClubSubscriptions(
    stripe: StripeLike,
    customerId: string,
    userId: string,
    priceId: string,
): Promise<StripeSubscription[]> {
    const { data } = await stripe.subscriptions.list({
        customer: customerId,
        status: 'all',
        limit: 100,
        expand: ['data.latest_invoice.payment_intent'],
    })
    return data.filter((s) => !DEAD.has(s.status) && isClubSubscription(s, userId, priceId))
}

function paymentIntentOf(sub: StripeSubscription): StripePaymentIntent | null {
    const inv = sub.latest_invoice
    if (!inv || typeof inv === 'string') return null
    const pi = inv.payment_intent
    return pi && typeof pi !== 'string' ? pi : null
}

const AWAITING_PAYMENT = new Set(['requires_payment_method', 'requires_confirmation', 'requires_action'])

/**
 * Stop an old subscription from ever charging again, then cancel it.
 *
 * Returns 'now_active' if Stripe collected one of its invoices while we were
 * working (the void fails on a paid invoice) — the member is paid up, and the
 * caller must stop.
 */
async function retire(stripe: StripeLike, sub: StripeSubscription): Promise<'retired' | 'now_active'> {
    const { data: invoices } = await stripe.invoices.list({ subscription: sub.id, limit: 100 })

    for (const inv of invoices) {
        if (inv.status === 'open' || inv.status === 'uncollectible') {
            try {
                await stripe.invoices.voidInvoice(inv.id)
            } catch (e) {
                const fresh = await stripe.subscriptions.retrieve(sub.id)
                if (LIVE.has(fresh.status)) return 'now_active'
                throw e
            }
        } else if (inv.status === 'draft') {
            await stripe.invoices.del(inv.id)
        }
    }

    // Tag it first: the cancellation webhook reads this and skips the
    // "your membership was cancelled" email, since the member is rejoining.
    await stripe.subscriptions.update(sub.id, {
        metadata: { ...sub.metadata, superseded_by_rejoin: 'true' },
    })
    try {
        await stripe.subscriptions.cancel(sub.id, {
            invoice_now: false,
            prorate: false,
            cancellation_details: { comment: 'Replaced by a Book Club rejoin' },
        })
    } catch (e) {
        // A second request may have cancelled it a moment ago — that is fine.
        const fresh = await stripe.subscriptions.retrieve(sub.id)
        if (!DEAD.has(fresh.status)) throw e
    }
    return 'retired'
}

export interface RejoinInput {
    stripe: StripeLike
    userId: string
    customerId: string
    row: SubscriptionRow | null
    priceId: string
    /** Writes the member's row with the service role. */
    saveRow: (fields: Record<string, unknown>) => Promise<void>
    /** For the idempotency key; injectable so tests are deterministic. */
    now?: () => number
}

export async function rejoin(input: RejoinInput): Promise<RejoinResult> {
    const { stripe, userId, customerId, row, priceId, saveRow } = input
    const now = input.now ?? Date.now

    if (!priceId || !priceId.startsWith('price_')) {
        return err(500, 'MISCONFIGURED', 'The monthly price is not configured.')
    }

    // 1. Eligibility — decided here, never by the browser.
    const enrollment = await hasPaidEnrollment(stripe, row, customerId, userId)
    if (!enrollment.paid) {
        return err(403, 'NOT_ELIGIBLE', 'Rejoining is for members who have paid the enrollment fee. Please use the normal join.')
    }

    // 2. What does Stripe say they have?
    const subs = await liveClubSubscriptions(stripe, customerId, userId, priceId)

    const paidUp = subs.find((s) => LIVE.has(s.status))
    if (paidUp) {
        if (paidUp.cancel_at_period_end) {
            return err(409, 'PENDING_CANCELLATION',
                'Your membership is still running until the end of the month you paid for. Resume it from your dashboard instead — no charge.')
        }
        // The database may have missed a webhook; set it straight from Stripe.
        await saveRow({ plan: 'premium', status: 'active', stripe_subscription_id: paidUp.id, expires_at: null, cancelled_at: null })
        return err(409, 'ALREADY_ACTIVE', 'Your membership is already active.')
    }

    // 3. A rejoin already waiting for payment → the same one again.
    const pending = subs.find((s) => s.status === 'incomplete' && s.metadata?.kind === 'rejoin')
    const pendingPi = pending ? paymentIntentOf(pending) : null
    if (pending && pendingPi?.client_secret && AWAITING_PAYMENT.has(pendingPi.status)) {
        await saveRow({ plan: 'premium', stripe_subscription_id: pending.id })
        return { kind: 'payment_required', subscriptionId: pending.id, clientSecret: pendingPi.client_secret, amount: pendingPi.amount, reused: true }
    }
    if (pending && pendingPi?.status === 'processing') {
        // Cancelling it now could strand a payment that is about to land.
        return err(409, 'PAYMENT_PROCESSING', 'Your $3.99 payment is still processing. Give it a minute, then refresh.')
    }

    // 4. Retire everything else that could still bill.
    for (const sub of subs) {
        const outcome = await retire(stripe, sub)
        if (outcome === 'now_active') {
            await saveRow({ plan: 'premium', status: 'active', stripe_subscription_id: sub.id, expires_at: null, cancelled_at: null })
            return err(409, 'ALREADY_ACTIVE', 'Your last payment just went through, so your membership is active again. Nothing more to pay.')
        }
    }

    // 5. The new subscription: charged now ($3.99), no trial.
    //    default_incomplete leaves it waiting for the browser to confirm the
    //    payment, and Stripe expires it (no charge) after 23 hours if they don't.
    //    No trial parameter is sent, and with trial_from_plan left off Stripe
    //    starts none — so the first invoice is the $3.99, due now. Checked below.
    //    The 10-minute idempotency window folds a double-click into one.
    const created = await stripe.subscriptions.create(
        {
            customer: customerId,
            items: [{ price: priceId }],
            payment_behavior: 'default_incomplete',
            payment_settings: { save_default_payment_method: 'on_subscription' },
            metadata: { user_id: userId, kind: 'rejoin' },
            expand: ['latest_invoice.payment_intent'],
        },
        { idempotencyKey: `rejoin:${userId}:${Math.floor(now() / 600_000)}` },
    )

    const fields: Record<string, unknown> = {
        plan: 'premium',
        stripe_subscription_id: created.id,
        monthly_rate: MONTHLY_CENTS / 100,
        expires_at: null,
        cancelled_at: null,
    }
    if (enrollment.source === 'stripe') fields.initial_fee_paid = ENROLLMENT_FEE_CENTS / 100

    // A trial would mean free access — that is a setup error, not a rejoin.
    if (created.status === 'trialing') {
        await stripe.subscriptions.cancel(created.id, { invoice_now: false, prorate: false })
        return err(500, 'MISCONFIGURED', 'The monthly price starts a free trial; rejoining must charge $3.99 now.')
    }

    // Settled without a card (account credit): it is already paid.
    if (LIVE.has(created.status)) {
        await saveRow({ ...fields, status: 'active' })
        return { kind: 'paid', subscriptionId: created.id }
    }

    // 6. Not a member until the webhook sees the payment: 'expired' is the
    //    one status that grants nothing and says nothing misleading.
    await saveRow({ ...fields, status: 'expired' })

    const pi = paymentIntentOf(created)
    if (!pi?.client_secret) {
        throw new Error(`Rejoin subscription ${created.id} has no payment to confirm`)
    }
    return { kind: 'payment_required', subscriptionId: created.id, clientSecret: pi.client_secret, amount: pi.amount, reused: false }
}
