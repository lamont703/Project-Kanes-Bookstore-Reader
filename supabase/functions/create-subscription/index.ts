import { stripe } from '../_shared/stripe-client.ts'
import { createAdminClient, createAuthClient } from '../_shared/supabase-client.ts'
import { corsHeaders } from '../_shared/cors.ts'
import { createErrorResponse } from '../_shared/errors.ts'
import { hasPaidEnrollment, liveClubSubscriptions, type StripeLike } from '../_shared/rejoin.ts'

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders })
    }

    try {
        const authHeader = req.headers.get('Authorization')
        if (!authHeader) {
            return createErrorResponse(401, 'UNAUTHORIZED', 'Missing authorization header')
        }

        const supabase = createAuthClient(authHeader)
        const { data: { user }, error: authError } = await supabase.auth.getUser()

        if (authError || !user) {
            return createErrorResponse(401, 'UNAUTHORIZED', 'User not found')
        }

        const { tshirtSize, mailingAddress, selectedBookIds, phone, fullName } = await req.json()

        if (!selectedBookIds || selectedBookIds.length !== 2) {
            return createErrorResponse(400, 'VALIDATION_ERROR', 'Please select exactly 2 free ebooks')
        }

        // 1. Get/Create Stripe Customer (Environment Aware)
        const { data: profile } = await supabase
            .from('users')
            .select('stripe_customer_id')
            .eq('id', user.id)
            .single()

        let customerId = profile?.stripe_customer_id

        if (customerId) {
            try {
                await stripe.customers.retrieve(customerId)
            } catch (error: any) {
                if (error.raw?.code === 'resource_missing' || error.statusCode === 404) {
                    customerId = null
                } else {
                    throw error
                }
            }
        }

        if (!customerId) {
            const customer = await stripe.customers.create({
                email: user.email,
                name: fullName || '',
                metadata: { supabase_user_id: user.id }
            })
            customerId = customer.id
            // Saved with the server's access: members can't change stripe_customer_id
            // on their own row (trigger trg_users_guard_protected_columns).
            const { error: saveError } = await createAdminClient().from('users').update({ stripe_customer_id: customerId }).eq('id', user.id)
            if (saveError) console.error(`[create-subscription] Couldn't save the Stripe customer for ${user.id}: ${saveError.message}`)
        }

        // 2. Never take the $49.99 twice, and never start a second membership.
        //    Someone who already paid it is sent to rejoin ($3.99) instead; a
        //    current member is told they already are. The browser shows the
        //    right button, but this is the check that counts.
        const { data: subRow } = await supabase
            .from('user_subscriptions')
            .select('plan, status, stripe_subscription_id, initial_fee_paid')
            .eq('user_id', user.id)
            .maybeSingle()

        const priceId = Deno.env.get('STRIPE_PREMIUM_RECURRING_PRICE_ID') ?? ''
        const live = await liveClubSubscriptions(stripe as unknown as StripeLike, customerId, user.id, priceId)
        if (live.some((s) => s.status === 'active' || s.status === 'trialing') ||
            (subRow?.plan === 'premium' && subRow?.status === 'active')) {
            return createErrorResponse(409, 'ALREADY_MEMBER', 'You are already a Book Club member.')
        }

        const enrollment = await hasPaidEnrollment(stripe as unknown as StripeLike, subRow ?? null, customerId, user.id)
        if (enrollment.paid) {
            return createErrorResponse(409, 'REJOIN_AVAILABLE',
                'You have already paid the enrollment fee, so you can rejoin for $3.99 instead.')
        }

        // 3. Create Payment Intent for $49.99 (Initial Fee)
        const paymentIntent = await stripe.paymentIntents.create({
            amount: 4999,
            currency: 'usd',
            customer: customerId,
            setup_future_usage: 'off_session',
            description: 'Kane\'s Komet Book Club Membership — Initial Fee',
            metadata: {
                user_id: user.id,
                type: 'subscription_initial',
                selected_book_ids: JSON.stringify(selectedBookIds),
                tshirt_size: tshirtSize,
                mailing_address: mailingAddress,
                full_name: fullName,
                phone: phone
            }
        })

        return new Response(JSON.stringify({
            success: true,
            clientSecret: paymentIntent.client_secret,
            paymentIntentId: paymentIntent.id
        }), {
            status: 200,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })

    } catch (error: any) {
        console.error('Subscription preparation error:', error)
        return createErrorResponse(500, 'INTERNAL_ERROR', error.message)
    }
})
