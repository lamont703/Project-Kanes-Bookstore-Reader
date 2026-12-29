"use client"

/**
 * Shows the "Sample data" banner on every Insights report that isn't real yet.
 * The layout can't see which report is open, so this reads the path.
 */

import { usePathname } from "next/navigation"
import { SampleBanner } from "./kit"

export function SampleBannerGate({ live }: { live: string[] }) {
    const pathname = usePathname()
    const section = pathname.replace(/^\/admin\/insights\/?/, "").split("/")[0] || "overview"
    if (live.includes(section)) return null
    return <SampleBanner partial={live.length > 0} />
}
