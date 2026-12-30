import type { Metadata } from "next"
import { Suspense } from "react"

import { InsightsNav } from "@/components/admin/insights/insights-nav"
import { SampleBannerGate } from "@/components/admin/insights/sample-banner-gate"
import { liveSectionsForViewer } from "@/lib/insights"
import { getEffectiveRole } from "@/lib/current-role"
import { emailStatsLive } from "@/lib/insights/email-stats"

export const metadata: Metadata = {
    title: "Insights | Kane's Komets Admin",
}

/**
 * Insights: what visitors and customers do on the site, for KD.
 *
 * Admins see every report. Employees see the two catalog reports only,
 * Products and Inventory (KD, 2026-12-15): those are the only Insights paths in
 * EMPLOYEE_ADMIN_PREFIXES (lib/roles.ts), so the middleware sends them back to
 * Products from anything else, and the tab bar shows them just those two.
 */
export default async function InsightsLayout({ children }: { children: React.ReactNode }) {
    const [role, liveTracked, emailLive] = await Promise.all([getEffectiveRole(), liveSectionsForViewer(), emailStatsLive()])
    // The Email page is real once GoHighLevel's numbers are stored (docs/email-numbers-plan.md).
    const live: string[] = emailLive ? [...liveTracked, "email"] : liveTracked
    return (
        <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6 lg:p-8">
            <header>
                <h1 className="font-display text-4xl tracking-wide text-foreground">Insights</h1>
                <p className="text-sm text-muted-foreground">
                    How people find the store, what they look at, what they buy, and what they read and play.
                </p>
            </header>
            <SampleBannerGate live={live} />
            {/* useSearchParams in the nav needs a Suspense boundary. */}
            <Suspense fallback={<div className="h-10 border-b border-border" />}>
                <InsightsNav role={role} />
            </Suspense>
            {children}
        </div>
    )
}
