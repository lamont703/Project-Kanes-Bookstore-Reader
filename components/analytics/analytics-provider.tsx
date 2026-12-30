"use client"

/**
 * Records a page view on every navigation, and a list view (with the genre or
 * sort chosen) on /browse. Mounted once in the root layout, inside Suspense
 * because it reads the search params.
 *
 * Opting in to analytics records the page the visitor is on; opting out stops
 * recording and forgets this browser's tracking ids. Turning Marketing off
 * tells the site, so browsing-based interest groups end (reportMarketingOff).
 * Does nothing at all while
 * tracking is switched off (lib/analytics/config.ts).
 */

import * as React from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { CONSENT_CHANGE_EVENT, hasConsent } from "@/lib/consent"
import { TRACKING_ENABLED } from "@/lib/analytics/config"
import { reportMarketingOff, stopTracking, track } from "@/lib/analytics/track"

function recordPage(pathname: string, params: URLSearchParams) {
    track("page_view")
    if (pathname === "/browse") {
        const genre = params.get("genre")?.slice(0, 100)
        const sort = params.get("sort")?.slice(0, 40)
        track(genre ? "filter" : "list_view", { props: { ...(genre ? { genre } : {}), ...(sort ? { sort } : {}) } })
    }
}

export function AnalyticsProvider() {
    const pathname = usePathname()
    const searchParams = useSearchParams()
    const query = searchParams.toString()

    React.useEffect(() => {
        if (!TRACKING_ENABLED) return
        recordPage(pathname, new URLSearchParams(query))
    }, [pathname, query])

    React.useEffect(() => {
        if (!TRACKING_ENABLED) return
        let allowed = hasConsent("analytics")
        let marketing = hasConsent("marketing")
        const onChange = () => {
            // Before anything else, so the visitor id is still there to send.
            const marketingNow = hasConsent("marketing")
            if (marketing && !marketingNow) reportMarketingOff()
            marketing = marketingNow

            const now = hasConsent("analytics")
            if (now && !allowed) recordPage(location.pathname, new URLSearchParams(location.search))
            if (!now && allowed) stopTracking()
            allowed = now
        }
        window.addEventListener(CONSENT_CHANGE_EVENT, onChange)
        return () => window.removeEventListener(CONSENT_CHANGE_EVENT, onChange)
    }, [])

    return null
}
