/**
 * Insights → Customers → Update GoHighLevel: tag everyone with the groups they
 * qualify for, and take off the ones they don't (docs/interest-groups-plan.md).
 *
 * Admins only (the real signed-in account, so View As can't). Does nothing
 * while tagging is switched off: see lib/interest-groups/server.ts.
 */

import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-api"
import { runInterestSync } from "@/lib/interest-groups/server"

export async function POST() {
    const ctx = await requireAdmin()
    if (!ctx) return NextResponse.json({ error: "Admins only" }, { status: 403 })

    const result = await runInterestSync()
    if (result.switchedOff) return NextResponse.json(result, { status: 409 })
    return NextResponse.json(result, { status: result.ok ? 200 : 502 })
}
