/**
 * "Refresh now" on Insights → Email (docs/email-numbers-plan.md).
 *
 * Real admins only: View As can't trigger it. Lists new GoHighLevel emails and
 * fetches totals for up to 10 that are due, through the read-only email-stats
 * function. Nothing is sent or changed in GoHighLevel.
 */

import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-api"
import { getViewerContext } from "@/lib/view-as/server"
import { refreshEmailStats } from "@/lib/email-stats/server"

export const maxDuration = 120

export async function POST() {
    const ctx = await requireAdmin()
    if (!ctx) return NextResponse.json({ error: "Admins only" }, { status: 403 })
    if ((await getViewerContext()).viewingAs) return NextResponse.json({ error: "Not available while viewing as someone else" }, { status: 403 })

    const result = await refreshEmailStats()
    return NextResponse.json(result, { status: result.ok ? 200 : 502 })
}
