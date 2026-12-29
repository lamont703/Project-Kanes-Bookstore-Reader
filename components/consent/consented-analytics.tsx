"use client"

/**
 * Vercel Analytics, loaded only after the visitor opts in to analytics.
 * Turning analytics off later stops it on the next page load (the script
 * cannot be unloaded from a page it already ran on).
 */

import * as React from "react"
import { Analytics } from "@vercel/analytics/next"
import { CONSENT_CHANGE_EVENT, hasConsent } from "@/lib/consent"

export function ConsentedAnalytics() {
    const [allowed, setAllowed] = React.useState(false)

    React.useEffect(() => {
        const sync = () => setAllowed(hasConsent("analytics"))
        sync()
        window.addEventListener(CONSENT_CHANGE_EVENT, sync)
        return () => window.removeEventListener(CONSENT_CHANGE_EVENT, sync)
    }, [])

    return allowed ? <Analytics /> : null
}
