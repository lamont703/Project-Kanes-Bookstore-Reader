/**
 * Where a person stands with the Book Club, from their user_subscriptions row.
 *
 * This only decides which button to show. Whether they may actually rejoin is
 * decided again — against Stripe — by the rejoin-subscription Edge Function, and
 * the normal join refuses anyone who already paid the fee
 * (supabase/functions/create-subscription). So getting this wrong costs a
 * confusing screen, never a double charge.
 *
 *   active  — a member. Admin-granted memberships land here too.
 *   ending  — cancelled, but still inside the month they paid for. Resuming is
 *             free (reactivate-subscription), so no rejoin.
 *   rejoin  — paid the $49.99 once, not a member now (cancelled, payment
 *             failed, or downgraded). One $3.99 brings them back.
 *   join    — never paid the $49.99: the normal join.
 *
 * Access itself is unchanged and still means plan 'premium' + status 'active'
 * (middleware, is_premium(), get-book-pages). 'ending' is a kind of 'active'.
 */
export type MembershipState = "active" | "ending" | "rejoin" | "join"

export interface MembershipRow {
    plan?: string | null
    status?: string | null
    initial_fee_paid?: number | string | null
    expires_at?: string | null
}

export function membershipState(row: MembershipRow | null | undefined, now = Date.now()): MembershipState {
    if (row?.plan === "premium" && row.status === "active") {
        const ends = row.expires_at ? Date.parse(row.expires_at) : NaN
        return Number.isFinite(ends) && ends > now ? "ending" : "active"
    }
    if (row?.initial_fee_paid != null && Number(row.initial_fee_paid) > 0) return "rejoin"
    return "join"
}

/** Members with access right now — what the Book Club page treats as "in". */
export function hasAccess(state: MembershipState): boolean {
    return state === "active" || state === "ending"
}

/**
 * The error code an Edge Function returned. supabase-js turns any non-2xx into a
 * generic "non-2xx status code" error and keeps the response on `context`.
 */
export async function functionError(error: unknown): Promise<{ code: string | null; message: string }> {
    const fallback = error instanceof Error ? error.message : "Something went wrong"
    const res = (error as { context?: Response } | null)?.context
    if (!res || typeof res.json !== "function") return { code: null, message: fallback }
    try {
        const body = await res.clone().json()
        return { code: body?.error?.code ?? null, message: body?.error?.message ?? fallback }
    } catch {
        return { code: null, message: fallback }
    }
}
