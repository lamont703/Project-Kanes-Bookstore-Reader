import { stripe } from '../_shared/stripe-client.ts'
import { createAdminClient, createAuthClient } from '../_shared/supabase-client.ts'
import { corsHeaders } from '../_shared/cors.ts'
import { createErrorResponse } from '../_shared/errors.ts'
import { rejoin, type StripeLike, type SubscriptionRow } from '../_shared/rejoin.ts'

/**
 * POST /functions/v1/rejoin-subscription
 *
 * Restarts Book Club membership for someone who has already paid the $49.99:
 * one $3.99 charge, now, on the same account. The rules live in
 * _shared/rejoin.ts; this file only authenticates and wires up Stripe and the
 * database.
 *
 * Takes no body — nothing the browser says decides eligibility or price.
 *
 * 200 { kind: 'payment_required', clientSecret, subscriptionId, amount }
 *     → confirm with Stripe Elements; access returns when the webhook sees it.
 * 200 { kind: 'paid' } → settled already (account credit).
 * 4xx { error: { code } } → NOT_ELIGIBLE (use the normal join),
 *     ALREADY_ACTIVE, PENDING_CANCELLATION (resume instead), PAYMENT_PROCESSING.
 */
Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders })
    }
    if (req.method !== 'POST') {
        return createErrorResponse(405, 'METHOD_NOT_ALLOWED', 'Use POST')
    }

    try {
        const authHeader = req.headers.get('Authorization')
        if (!authHeader) {
            return createErrorResponse(401, 'UNAUTHORIZED', 'Missing authorization header')
        }

        const token = authHeader.replace('Bearer ', '')
        const { data: { user }, error: authError } = await createAuthClient(authHeader).auth.getUser(token)
        if (authError || !user) {
            return createErrorResponse(401, 'UNAUTHORIZED', 'User not found or session expired')
        }

        // Service role from here on: members cannot update their own
        // user_subscriptions row (RLS gives them SELECT only), and the reads must
        // not depend on what the member's session is allowed to see.
        const admin = createAdminClient()

        const [{ data: profile }, { data: row }] = await Promise.all([
            admin.from('users').select('stripe_customer_id, email, full_name, is_banned').eq('id', user.id).single(),
            admin.from('user_subscriptions')
                .select('plan, status, stripe_subscription_id, initial_fee_paid')
                .eq('user_id', user.id)
                .maybeSingle(),
        ])

        if (profile?.is_banned) {
            return createErrorResponse(403, 'NOT_ELIGIBLE', 'This account cannot rejoin. Please contact us.')
        }

        // The customer the old membership lived on. Keeping it means Stripe can
        // see the old subscription and invoices, which is the whole point.
        let customerId: string | null = profile?.stripe_customer_id ?? null
        if (customerId) {
            try {
                const c = await stripe.customers.retrieve(customerId)
                if ((c as { deleted?: boolean }).deleted) customerId = null
            } catch (e: any) {
                // A customer from the other Stripe mode (test vs live) or a
                // deleted one: there is no old subscription to worry about.
                if (e?.raw?.code === 'resource_missing' || e?.statusCode === 404) customerId = null
                else throw e
            }
        }

        if (!customerId) {
            // Eligibility still holds if the database recorded the fee; the new
            // subscription then needs a customer to live on.
            if (!(row?.initial_fee_paid != null && Number(row.initial_fee_paid) > 0)) {
                return createErrorResponse(403, 'NOT_ELIGIBLE',
                    'Rejoining is for members who have paid the enrollment fee. Please use the normal join.')
            }
            const customer = await stripe.customers.create(
                { email: user.email, name: profile?.full_name ?? undefined, metadata: { supabase_user_id: user.id } },
                { idempotencyKey: `rejoin-customer:${user.id}` },
            )
            customerId = customer.id
            await admin.from('users').update({ stripe_customer_id: customerId }).eq('id', user.id)
        }

        if (!customerId) throw new Error('No Stripe customer after setup')

        const result = await rejoin({
            stripe: stripe as unknown as StripeLike,
            userId: user.id,
            customerId,
            row: (row as SubscriptionRow | null) ?? null,
            priceId: Deno.env.get('STRIPE_PREMIUM_RECURRING_PRICE_ID') ?? '',
            saveRow: async (fields) => {
                const { error } = await admin
                    .from('user_subscriptions')
                    .upsert({ user_id: user.id, ...fields }, { onConflict: 'user_id' })
                if (error) throw new Error(`Could not save the membership row: ${error.message}`)
            },
        })

        if (result.kind === 'error') {
            console.log(`[rejoin-subscription] ${user.id}: ${result.code}`)
            return createErrorResponse(result.status, result.code, result.message)
        }

        console.log(`[rejoin-subscription] ${user.id}: ${result.kind} ${result.subscriptionId}`)
        return new Response(JSON.stringify(result), {
            status: 200,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
    } catch (error: any) {
        console.error('[rejoin-subscription] failed:', error)
        return createErrorResponse(500, 'INTERNAL_ERROR', 'Could not start your rejoin. Nothing was charged. Please try again.')
    }
})
