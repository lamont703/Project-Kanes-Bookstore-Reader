/**
 * Whole-report CSV export: GET /admin/insights/export/<report>?range=…
 *
 * Every headline figure and table of one Insights report as a single CSV,
 * for the same period the page shows. Per-table exports happen in the browser
 * (chart-card.tsx); this is the "everything on this tab" button in the nav.
 *
 * Access: the middleware already gates /admin by role (lib/roles.ts, where
 * employees are allowed only the products and inventory exports). The check
 * is repeated here so the file can never leak if the middleware's matcher
 * changes, and employees' product export drops the revenue columns, the same
 * as their Products page does.
 */

import { NextResponse, type NextRequest } from "next/server"
import { getSearchLog, searchRowsForTraffic } from "@/lib/insights/searches"
import { emailStatsForExport, getEmailStats } from "@/lib/insights/email-stats"

import { getEffectiveRole } from "@/lib/current-role"
import { CSV_BOM, reportToCsv } from "@/lib/insights/csv"
import { getInsights, parsePeriod, type Insights } from "@/lib/insights"
import { adminRedirectFor, isAdminRole } from "@/lib/roles"

const REPORTS = {
    overview: { key: "overview", title: "Overview" },
    traffic: { key: "traffic", title: "Traffic" },
    sales: { key: "sales", title: "Sales" },
    profit: { key: "profit", title: "Profit" },
    "book-club": { key: "bookClub", title: "Book Club" },
    products: { key: "products", title: "Products" },
    inventory: { key: "inventory", title: "Inventory" },
    customers: { key: "customers", title: "Customers" },
    dealers: { key: "dealers", title: "Dealers" },
    email: { key: "email", title: "Email" },
    games: { key: "games", title: "Games" },
    reading: { key: "reading", title: "Reading" },
} as const satisfies Record<string, { key: keyof Insights; title: string }>

export async function GET(request: NextRequest, { params }: { params: Promise<{ report: string }> }) {
    const { report } = await params
    const def = REPORTS[report as keyof typeof REPORTS]
    if (!def) return NextResponse.json({ error: "Unknown report" }, { status: 404 })

    const role = await getEffectiveRole()
    if (adminRedirectFor(role, request.nextUrl.pathname)) {
        return NextResponse.json({ error: "Not allowed" }, { status: 403 })
    }

    const sp = request.nextUrl.searchParams
    const period = parsePeriod({ range: sp.get("range") ?? undefined, from: sp.get("from") ?? undefined, to: sp.get("to") ?? undefined })
    const insights = await getInsights(period)
    let data = insights[def.key] as unknown as Record<string, unknown>

    // Site searches come from the search log once it has data (admins only).
    if (def.key === "traffic") {
        const searchLog = await getSearchLog(period)
        if (searchLog) data = { ...data, searches: searchRowsForTraffic(searchLog), totalSearches: searchLog.total }
    }

    // Email comes from GoHighLevel's stored numbers once there are any (docs/email-numbers-plan.md).
    let emailLive = false
    if (def.key === "email") {
        const stats = await getEmailStats(period)
        if (stats?.hasAny) {
            data = emailStatsForExport(stats)
            emailLive = true
        }
    }

    // Employees never see revenue (KD, 2026-12-15).
    if (!isAdminRole(role) && def.key === "products") {
        data = { products: insights.products.products.map(({ revenue: _revenue, ...rest }) => rest) }
    }

    const isLive = emailLive || (insights.liveSections as string[]).includes(def.key)
    const title = `Kane's Komets Insights: ${def.title}${isLive ? "" : " (SAMPLE DATA, not real figures)"}`
    const csv = CSV_BOM + reportToCsv(title, `${period.label} (${period.from} to ${period.to})`, data)
    const filename = `insights-${report}-${period.from}-to-${period.to}.csv`

    return new NextResponse(csv, {
        headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="${filename}"`,
            "Cache-Control": "private, no-store",
        },
    })
}
