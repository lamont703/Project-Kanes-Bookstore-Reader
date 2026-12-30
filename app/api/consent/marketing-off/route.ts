/**
 * Called by the browser when someone turns Marketing off (decided 2026-12-30:
 * browsing-based interest groups end straight away).
 *
 * Works out whose account it is, from the sign-in cookie or else from the
 * browser's visitor id (if that browser's browsing was linked to an account),
 * records the time in marketing_withdrawals, and updates that person's
 * GoHighLevel tags. Browsing from before that time no longer counts toward any
 * group; the browsing itself stays saved, as the privacy policy says.
 *
 * Always answers 204, whatever happened, so it reveals nothing about accounts.
 * While interest tagging is switched off, the time is still recorded and the
 * tags are put right at the first update.
 */

import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { TRACKING_ENABLED, UUID_RE } from "@/lib/analytics/config"
import { runInterestSync } from "@/lib/interest-groups/server"

const done = () => new Response(null, { status: 204 })

export async function POST(request: Request) {
    if (!TRACKING_ENABLED) return done()
    try {
        const body = await request.json().catch(() => null)
        const visitorId = typeof body?.visitorId === "string" && UUID_RE.test(body.visitorId) ? body.visitorId : null

        let userId: string | null = null
        const supabase = await createClient()
        const { data } = await supabase.auth.getUser()
        if (data.user) userId = data.user.id

        const admin = createAdminClient()
        if (!userId && visitorId) {
            const { data: visitor } = await admin.from("analytics_visitors").select("user_id").eq("id", visitorId).maybeSingle()
            userId = visitor?.user_id ?? null
        }
        if (!userId) return done()

        const { error } = await admin
            .from("marketing_withdrawals")
            .upsert({ user_id: userId, withdrawn_at: new Date().toISOString() }, { onConflict: "user_id" })
        if (error) {
            console.error("[marketing-off] couldn't record:", error.code)
            return done()
        }
        await runInterestSync({ userId })
    } catch (e) {
        console.error("[marketing-off] failed:", (e as Error).message.slice(0, 200))
    }
    return done()
}
