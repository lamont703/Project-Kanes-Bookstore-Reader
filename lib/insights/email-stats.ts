/**
 * The Email page's real numbers, read from ghl_email_stats
 * (docs/email-numbers-plan.md; the report itself is built in
 * lib/email-stats/report.ts).
 *
 * Admins only (the effective role, so View As a non-admin sees nothing).
 * Returns null when the viewer isn't an admin or the table can't be read;
 * the report's hasAny is false until the first refresh has stored something.
 */

import "server-only"

import { cache } from "react"
import { createAdminClient } from "@/lib/supabase/admin"
import { getEffectiveRole } from "@/lib/current-role"
import { buildEmailStatsReport, type EmailStatsReport, type EmailStatsRow } from "@/lib/email-stats/report"
import type { Period } from "./types"

export type { EmailStatsReport } from "@/lib/email-stats/report"
export { emailStatsForExport } from "@/lib/email-stats/report"

export const getEmailStats = cache(async (period: Period): Promise<EmailStatsReport | null> => {
    if ((await getEffectiveRole()) !== "admin") return null
    try {
        const { data, error } = await createAdminClient()
            .from("ghl_email_stats")
            .select(
                "id, ghl_source, name, subject, status, completed_at, sent, accepted, delivered, opened, clicked, unsubscribed, complained, hard_bounced, soft_bounced, rejected, failed, replied, stats_fetched_at, is_marketing, excluded_reason, include_override",
            )
            .order("completed_at", { ascending: false })
            .limit(5000)
        if (error) return null
        return buildEmailStatsReport((data ?? []) as EmailStatsRow[], period)
    } catch {
        return null
    }
})

/** For the sample banner: true for admins once any email's numbers are stored. */
export const emailStatsLive = cache(async (): Promise<boolean> => {
    if ((await getEffectiveRole()) !== "admin") return false
    try {
        const { data, error } = await createAdminClient().from("ghl_email_stats").select("id").not("stats_fetched_at", "is", null).limit(1)
        return !error && !!data?.length
    } catch {
        return false
    }
})
