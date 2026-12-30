/**
 * Delete one customer's tracked browsing (a deletion request; decided 2026-12-29).
 *
 * Admins only, checked against the real signed-in account (requireAdmin), so a
 * View As session can't do it. Removes:
 *   - every event linked to the account, and
 *   - every browser ever linked to it, with that browser's visits and events,
 *     including any it recorded before sign-in, and
 *   - every search saved to the account (search_log; docs/site-search-report-plan.md).
 *     Searches saved without a name can't be traced to anyone, so they stay.
 * Orders, the account, its access and anything else stay untouched. Then it
 * updates the person's GoHighLevel interest tags, so browsing-based groups end.
 *
 * Before migration 20261231000000 has run there is nothing to delete; the route
 * says so instead of failing.
 */

import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-api"
import { UUID_RE } from "@/lib/analytics/config"
import { runInterestSync } from "@/lib/interest-groups/server"

// Postgres says 42P01; the Supabase API says PGRST205 ("not in the schema cache").
const MISSING_TABLE = new Set(["42P01", "PGRST205"])

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
    const ctx = await requireAdmin()
    if (!ctx) return NextResponse.json({ error: "Admins only" }, { status: 403 })

    const { id } = await params
    if (!UUID_RE.test(id)) return NextResponse.json({ error: "Unknown customer" }, { status: 400 })

    // Searches first: they don't depend on the tracking tables.
    const searches = await ctx.admin.from("search_log").delete({ count: "exact" }).eq("user_id", id)
    if (searches.error && !MISSING_TABLE.has(searches.error.code)) {
        return NextResponse.json({ error: "Couldn't delete the saved searches. Nothing was removed." }, { status: 500 })
    }
    const deletedSearches = searches.error ? 0 : (searches.count ?? 0)

    const events = await ctx.admin.from("analytics_events").delete({ count: "exact" }).eq("user_id", id)
    if (events.error) {
        if (MISSING_TABLE.has(events.error.code)) return NextResponse.json({ deletedEvents: 0, deletedBrowsers: 0, deletedSearches, trackingTables: false })
        return NextResponse.json(
            { error: "Saved searches were deleted, but the browsing history was not. Try again.", deletedSearches },
            { status: 500 },
        )
    }

    // Deleting a browser removes its visits and events too (on delete cascade).
    const browsers = await ctx.admin.from("analytics_visitors").delete({ count: "exact" }).eq("user_id", id)
    if (browsers.error) {
        return NextResponse.json(
            { error: "Linked browsing was deleted, but the browsers linked to this account were not. Try again.", deletedEvents: events.count ?? 0, deletedSearches },
            { status: 500 },
        )
    }

    // Browsing-based interest groups end with the browsing (docs/interest-groups-plan.md).
    // While tagging is switched off this does nothing; the next update puts it right.
    const interest = await runInterestSync({ userId: id })

    return NextResponse.json({
        deletedEvents: events.count ?? 0,
        deletedBrowsers: browsers.count ?? 0,
        deletedSearches,
        trackingTables: true,
        interestTagsUpdated: interest.ok,
    })
}
