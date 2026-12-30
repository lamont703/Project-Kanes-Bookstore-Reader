/**
 * Real Insights numbers from first-party tracking (migration 20261231000000)
 * and the orders table.
 *
 * Four reports become real: Overview, Traffic, Products and Customers. The rest
 * stay sample (lib/insights/sample.ts) until something records their data.
 *
 * Live numbers are shown only when all of these hold, otherwise every report
 * stays sample, exactly as before:
 *   - tracking is switched on (lib/analytics/config.ts),
 *   - the viewer is an admin. Employees never see tracked data (decided
 *     2026-12-29), so their Products report stays sample,
 *   - the tracking tables exist.
 *
 * Reads use the service role, server-side only. What tracking can't know yet
 * is left empty (shown as "—"), never guessed: orders per traffic source (an
 * order isn't tied to a visit), time on page, and search click-throughs.
 *
 * Periods are store days (America/New_York). A day's start is worked out from
 * that day's noon offset, so on the two daylight-saving days a year the
 * boundary can be off by an hour.
 *
 * Volume: each list is read in pages of 1,000 rows, up to 100,000 per period.
 * Past that, add the daily summary table from docs/first-party-analytics-plan.md.
 */

import "server-only"

import { cache } from "react"
import { createAdminClient } from "@/lib/supabase/admin"
import { TRACKING_ENABLED } from "@/lib/analytics/config"
import { getEffectiveRole } from "@/lib/current-role"
import { toBuckets } from "./sample"
import {
    STORE_TIME_ZONE,
    addDays,
    todayInStore,
    type CustomersReport,
    type DailyPoint,
    type Kpi,
    type OverviewReport,
    type Period,
    type ProductsReport,
    type Row,
    type TrafficReport,
} from "./types"

export const LIVE_SECTIONS = ["overview", "traffic", "products", "customers"] as const
export type LiveSection = (typeof LIVE_SECTIONS)[number]

const PAGE = 1000
const CAP = 100_000
const PAID = ["confirmed", "fulfilled"]

type Admin = ReturnType<typeof createAdminClient>

/** Which reports this viewer sees as real numbers. Empty means all sample. */
export const liveSectionsForViewer = cache(async (): Promise<LiveSection[]> => {
    if (!TRACKING_ENABLED) return []
    if ((await getEffectiveRole()) !== "admin") return []
    const { error } = await createAdminClient().from("analytics_sessions").select("id").limit(1)
    return error ? [] : [...LIVE_SECTIONS]
})

// ------------------------------------------------------------------ time

const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: STORE_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" })
const hourFmt = new Intl.DateTimeFormat("en-US", { timeZone: STORE_TIME_ZONE, hour: "numeric", hourCycle: "h23" })

function startOfStoreDay(iso: string): string {
    const noon = Date.parse(`${iso}T12:00:00Z`)
    const offsetHours = 12 - (Number(hourFmt.format(noon)) % 24)
    return new Date(Date.parse(`${iso}T00:00:00Z`) + offsetHours * 3_600_000).toISOString()
}

const storeDay = (ts: string) => dayFmt.format(new Date(ts))
const storeHour = (ts: string) => Number(hourFmt.format(new Date(ts))) % 24

interface Range {
    from: string
    to: string
    start: string
    end: string
}

function rangeOf(from: string, to: string): Range {
    return { from, to, start: startOfStoreDay(from), end: startOfStoreDay(addDays(to, 1)) }
}

/** A period's first and last instants (store days), for other server-side reports. */
export function periodBounds(period: Pick<Period, "from" | "to">): { start: string; end: string } {
    const r = rangeOf(period.from, period.to)
    return { start: r.start, end: r.end }
}

// ------------------------------------------------------------------ reads

/** Read every row a query returns, a page at a time. `make` must build a fresh, ordered query. */
async function readAll<T>(make: () => any): Promise<T[]> {
    const out: T[] = []
    for (let from = 0; from < CAP; from += PAGE) {
        const { data, error } = await make().range(from, from + PAGE - 1)
        if (error) throw new Error(`${error.code ?? ""} ${error.message}`)
        out.push(...(data as T[]))
        if (!data || data.length < PAGE) break
    }
    return out
}

async function readIn<T>(admin: Admin, table: string, columns: string, column: string, ids: string[]): Promise<T[]> {
    const out: T[] = []
    for (let i = 0; i < ids.length; i += 200) {
        const { data, error } = await admin.from(table).select(columns).in(column, ids.slice(i, i + 200))
        if (error) throw new Error(`${error.code ?? ""} ${error.message}`)
        out.push(...((data ?? []) as T[]))
    }
    return out
}

interface SessionRow {
    id: string
    visitor_id: string
    started_at: string
    landing_path: string | null
    referrer_host: string | null
    utm_source: string | null
    utm_medium: string | null
    utm_campaign: string | null
    device: string | null
    region: string | null
    city: string | null
    page_views: number
}

interface EventRow {
    id: number
    name: string
    occurred_at: string
    session_id: string
    user_id: string | null
    path: string
    book_id: string | null
    genre: string | null
    merch_category: string | null
    props: Record<string, unknown>
}

interface OrderRow {
    id: string
    user_id: string | null
    total: number | string
    placed_at: string
}

interface BookRow {
    id: string
    title: string
    product_type: "book" | "merch"
    genre: string | null
    merch_category: string | null
}

const sessionsIn = (admin: Admin, r: Range) =>
    readAll<SessionRow>(() =>
        admin
            .from("analytics_sessions")
            .select("id, visitor_id, started_at, landing_path, referrer_host, utm_source, utm_medium, utm_campaign, device, region, city, page_views")
            .gte("started_at", r.start)
            .lt("started_at", r.end)
            .order("started_at")
            .order("id"),
    )

const ordersIn = (admin: Admin, r: Range) =>
    readAll<OrderRow>(() =>
        admin
            .from("orders")
            .select("id, user_id, total, placed_at")
            .in("status", PAID)
            .gte("placed_at", r.start)
            .lt("placed_at", r.end)
            .order("placed_at")
            .order("id"),
    )

const eventsIn = (admin: Admin, r: Range) =>
    readAll<EventRow>(() =>
        admin
            .from("analytics_events")
            .select("id, name, occurred_at, session_id, user_id, path, book_id, genre, merch_category, props")
            .in("name", ["page_view", "item_view", "add_to_cart", "search"])
            .gte("occurred_at", r.start)
            .lt("occurred_at", r.end)
            .order("id"),
    )

// ------------------------------------------------------------------ helpers

const round = (n: number, dp = 0) => Math.round(n * 10 ** dp) / 10 ** dp
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const money = (v: number | string) => Number(v) || 0

function countBy<T>(items: T[], key: (t: T) => string | null): Map<string, number> {
    const m = new Map<string, number>()
    for (const it of items) {
        const k = key(it)
        if (k !== null) m.set(k, (m.get(k) ?? 0) + 1)
    }
    return m
}

const top = (m: Map<string, number>, n: number) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n)

/** Bucket keys for a period, and the bucket a timestamp falls in (null: outside the hours shown). */
function bucketer(period: Range, bucket: Period["bucket"], hours: number) {
    if (bucket === "hour") {
        const keys = Array.from({ length: hours }, (_, h) => `${period.from}T${String(h).padStart(2, "0")}`)
        return { keys, keyOf: (ts: string) => (storeHour(ts) < hours ? `${period.from}T${String(storeHour(ts)).padStart(2, "0")}` : null) }
    }
    const keys: string[] = []
    for (let d = period.from; d <= period.to; d = addDays(d, 1)) keys.push(d)
    return { keys, keyOf: (ts: string) => storeDay(ts) }
}

function series(r: Range, bucket: Period["bucket"], hours: number, sessions: SessionRow[], orders: OrderRow[]): DailyPoint[] {
    const { keys, keyOf } = bucketer(r, bucket, hours)
    const points = new Map(keys.map((k) => [k, { visitors: new Set<string>(), sessions: 0, orders: 0, revenue: 0 }]))
    for (const s of sessions) {
        const p = points.get(keyOf(s.started_at) ?? "")
        if (!p) continue
        p.sessions++
        p.visitors.add(s.visitor_id)
    }
    for (const o of orders) {
        const p = points.get(keyOf(o.placed_at) ?? "")
        if (!p) continue
        p.orders++
        p.revenue += money(o.total)
    }
    const daily = keys.map((date) => {
        const p = points.get(date)!
        return { date, visitors: p.visitors.size, sessions: p.sessions, orders: p.orders, revenue: round(p.revenue, 2) }
    })
    return bucket === "week" ? toBuckets(daily, "week") : daily
}

/** Rows inside the hours shown (all of them unless the period is today, by the hour). */
function within<T>(rows: T[], ts: (t: T) => string, bucket: Period["bucket"], hours: number): T[] {
    return bucket === "hour" ? rows.filter((r) => storeHour(ts(r)) < hours) : rows
}

function kpi(value: number, previous: number, trend: number[]): Kpi {
    return { value: round(value, 2), previous: round(previous, 2), trend: trend.map((v) => round(v, 2)) }
}

function sourceOf(s: SessionRow): { source: string; medium: string } {
    if (s.utm_source) return { source: s.utm_source, medium: s.utm_medium ?? "campaign" }
    const host = (s.referrer_host ?? "").toLowerCase().replace(/^www\./, "")
    if (!host) return { source: "Direct (typed or bookmarked)", medium: "none" }
    const named: [RegExp, string, string][] = [
        [/(^|\.)google\./, "Google search", "organic"],
        [/(^|\.)bing\.com$/, "Bing search", "organic"],
        [/duckduckgo\.com$/, "DuckDuckGo search", "organic"],
        [/(^|\.)yahoo\./, "Yahoo search", "organic"],
        [/instagram\.com$/, "Instagram", "social"],
        [/(facebook\.com|fb\.com|fb\.me)$/, "Facebook", "social"],
        [/tiktok\.com$/, "TikTok", "social"],
        [/(t\.co|twitter\.com|x\.com)$/, "X (Twitter)", "social"],
        [/pinterest\./, "Pinterest", "social"],
        [/youtube\.com$/, "YouTube", "social"],
        [/(leadconnectorhq|msgsndr|gohighlevel)\./, "GoHighLevel email", "email"],
    ]
    for (const [re, source, medium] of named) if (re.test(host)) return { source, medium }
    return { source: host, medium: "referral" }
}

function pageLabel(path: string, titles: Map<string, string>): string {
    if (path === "/") return "Home"
    const [, top, id] = path.split("/")
    if ((top === "book" || top === "product") && id) return titles.get(id) ?? (top === "book" ? "A book page" : "A product page")
    const names: Record<string, string> = {
        browse: "Browse", morefunk: "More Funk", "book-club": "Book Club", games: "Games", characters: "Characters",
        cart: "Cart", checkout: "Checkout", dashboard: "Dashboard", read: "Reader", login: "Sign in",
    }
    if (top === "games" && id) return `Games: ${id.replace(/-/g, " ")}`
    return names[top] ?? path
}

// ------------------------------------------------------------------ reports

export type LiveReports = { overview: OverviewReport; traffic: TrafficReport; products: ProductsReport; customers: CustomersReport }

export const liveReports = cache(async (periodKey: string, period: Period): Promise<LiveReports> => {
    void periodKey // the cache key: one read per period per request
    const admin = createAdminClient()
    const cur = rangeOf(period.from, period.to)
    const prev = rangeOf(addDays(period.from, -period.days), addDays(period.from, -1))
    const today = todayInStore()
    const hours = period.bucket === "hour" && period.to === today ? storeHour(new Date().toISOString()) + 1 : 24

    const [sessionsAll, prevSessionsAll, ordersAll, prevOrdersAll, events, books, categories] = await Promise.all([
        sessionsIn(admin, cur),
        sessionsIn(admin, prev),
        ordersIn(admin, cur),
        ordersIn(admin, prev),
        eventsIn(admin, cur),
        readAll<BookRow>(() => admin.from("books").select("id, title, product_type, genre, merch_category").is("deleted_at", null).eq("status", "published").order("id")),
        readAll<{ name: string; label: string }>(() => admin.from("merch_categories").select("name, label").order("name")),
    ])

    const sessions = within(sessionsAll, (s) => s.started_at, period.bucket, hours)
    const prevSessions = within(prevSessionsAll, (s) => s.started_at, period.bucket, hours)
    const orders = within(ordersAll, (o) => o.placed_at, period.bucket, hours)
    const prevOrders = within(prevOrdersAll, (o) => o.placed_at, period.bucket, hours)

    const titles = new Map(books.map((b) => [b.id, b.title]))
    const catLabel = new Map(categories.map((c) => [c.name, c.label]))
    const interestOf = (e: EventRow) => e.genre ?? (e.merch_category ? (catLabel.get(e.merch_category) ?? e.merch_category) : null)

    // ---- overview
    const daily = series(cur, period.bucket, hours, sessions, orders)
    const prevDaily = series(prev, period.bucket, hours, prevSessions, prevOrders)
    const visitorIds = new Set(sessions.map((s) => s.visitor_id))
    const prevVisitorIds = new Set(prevSessions.map((s) => s.visitor_id))
    const revenue = sum(orders.map((o) => money(o.total)))
    const prevRevenue = sum(prevOrders.map((o) => money(o.total)))
    const firstSeen = await readIn<{ id: string; first_seen_at: string }>(admin, "analytics_visitors", "id, first_seen_at", "id", [...visitorIds])
    const returning = firstSeen.filter((v) => v.first_seen_at < cur.start).length
    const deviceNames: Record<string, string> = { mobile: "Phone", desktop: "Desktop", tablet: "Tablet" }
    const pageViews = events.filter((e) => e.name === "page_view")

    const overview: OverviewReport = {
        kpis: {
            visitors: kpi(visitorIds.size, prevVisitorIds.size, daily.map((d) => d.visitors)),
            sessions: kpi(sessions.length, prevSessions.length, daily.map((d) => d.sessions)),
            orders: kpi(orders.length, prevOrders.length, daily.map((d) => d.orders)),
            revenue: kpi(revenue, prevRevenue, daily.map((d) => d.revenue)),
            conversionRate: kpi(
                sessions.length ? (orders.length / sessions.length) * 100 : 0,
                prevSessions.length ? (prevOrders.length / prevSessions.length) * 100 : 0,
                daily.map((d) => (d.sessions ? (d.orders / d.sessions) * 100 : 0)),
            ),
            averageOrderValue: kpi(
                orders.length ? revenue / orders.length : 0,
                prevOrders.length ? prevRevenue / prevOrders.length : 0,
                daily.map((d) => (d.orders ? d.revenue / d.orders : 0)),
            ),
        },
        daily,
        newVsReturning: { newVisitors: visitorIds.size - returning, returning },
        devices: top(countBy(sessions, (s) => deviceNames[s.device ?? ""] ?? "Unknown"), 4).map(([label, value]) => ({ label, value })),
        topPages: top(countBy(pageViews, (e) => e.path), 10).map(([path, views]) => ({ page: pageLabel(path, titles), path, views, avgTime: null })),
        topCities: top(countBy(sessions, (s) => (s.city ? `${s.city}${s.region ? `, ${s.region}` : ""}` : null)), 10).map(([city, n]) => ({ city, sessions: n, orders: null })),
    }

    // ---- traffic
    const bySource = new Map<string, { source: string; medium: string; sessions: number }>()
    for (const s of sessions) {
        const { source, medium } = sourceOf(s)
        const k = `${source}|${medium}`
        const row = bySource.get(k) ?? { source, medium, sessions: 0 }
        row.sessions++
        bySource.set(k, row)
    }
    const byCampaign = new Map<string, { campaign: string; source: string; sessions: number }>()
    for (const s of sessions) {
        if (!s.utm_campaign) continue
        const source = sourceOf(s).source
        const k = `${s.utm_campaign}|${source}`
        const row = byCampaign.get(k) ?? { campaign: s.utm_campaign, source, sessions: 0 }
        row.sessions++
        byCampaign.set(k, row)
    }
    const byLanding = new Map<string, { sessions: number; bounced: number }>()
    for (const s of sessions) {
        const label = pageLabel(s.landing_path ?? "/", titles)
        const row = byLanding.get(label) ?? { sessions: 0, bounced: 0 }
        row.sessions++
        if (s.page_views <= 1) row.bounced++
        byLanding.set(label, row)
    }
    const searchEvents = events.filter((e) => e.name === "search" && typeof e.props?.term === "string")
    const bySearch = new Map<string, { searches: number; results: number | null }>()
    for (const e of searchEvents) {
        const term = String(e.props.term)
        const row = bySearch.get(term) ?? { searches: 0, results: null }
        row.searches++
        if (typeof e.props.results === "number") row.results = e.props.results // the latest wins: events are in order
        bySearch.set(term, row)
    }
    const traffic: TrafficReport = {
        sources: [...bySource.values()].sort((a, b) => b.sessions - a.sessions).map((r) => ({ ...r, orders: null, revenue: null, conversion: null })),
        campaigns: [...byCampaign.values()].sort((a, b) => b.sessions - a.sessions).map((r) => ({ ...r, orders: null, revenue: null })),
        landingPages: [...byLanding.entries()]
            .sort((a, b) => b[1].sessions - a[1].sessions)
            .slice(0, 15)
            .map(([page, r]) => ({ page, sessions: r.sessions, bounceRate: round((r.bounced / r.sessions) * 100, 1), conversion: null })),
        searches: [...bySearch.entries()]
            .sort((a, b) => b[1].searches - a[1].searches)
            .slice(0, 25)
            .map(([term, r]) => ({ term, searches: r.searches, results: r.results, clicked: null, status: r.results === null ? null : r.results > 0 ? "Found" : "Not carried" })),
        totalSearches: searchEvents.length,
    }

    // ---- products
    const items = await readIn<{ book_id: string; quantity: number; unit_price: number | string }>(
        admin, "order_items", "book_id, quantity, unit_price", "order_id", orders.map((o) => o.id),
    )
    const views = countBy(events.filter((e) => e.name === "item_view"), (e) => e.book_id)
    const adds = countBy(events.filter((e) => e.name === "add_to_cart"), (e) => e.book_id)
    const sold = new Map<string, { units: number; revenue: number }>()
    for (const it of items) {
        const row = sold.get(it.book_id) ?? { units: 0, revenue: 0 }
        row.units += it.quantity
        row.revenue += it.quantity * money(it.unit_price)
        sold.set(it.book_id, row)
    }
    const products: ProductsReport = {
        products: books.map((b) => {
            const v = views.get(b.id) ?? 0
            const s = sold.get(b.id) ?? { units: 0, revenue: 0 }
            return {
                product: b.title,
                type: b.product_type === "merch" ? "More Funk" : "Book",
                category: b.product_type === "merch" ? (catLabel.get(b.merch_category ?? "") ?? b.merch_category ?? "") : (b.genre ?? ""),
                views: v,
                addToCart: adds.get(b.id) ?? 0,
                purchases: s.units,
                conversion: v ? round((s.units / v) * 100, 1) : 0,
                revenue: round(s.revenue, 2),
            }
        }),
    }

    // ---- customers (only browsing linked to an account: marketing consent on)
    const interestEvents = events.filter((e) => e.name === "item_view" || e.name === "add_to_cart")
    const allInterests = countBy(interestEvents, interestOf)
    const interestTotal = sum([...allInterests.values()])
    const perUser = new Map<string, { sessions: Set<string>; last: string; interests: Map<string, number> }>()
    for (const e of events) {
        if (!e.user_id) continue
        const u = perUser.get(e.user_id) ?? { sessions: new Set<string>(), last: e.occurred_at, interests: new Map<string, number>() }
        u.sessions.add(e.session_id)
        if (e.occurred_at > u.last) u.last = e.occurred_at
        const i = e.name === "item_view" || e.name === "add_to_cart" ? interestOf(e) : null
        if (i) u.interests.set(i, (u.interests.get(i) ?? 0) + 1)
        perUser.set(e.user_id, u)
    }
    const userIds = [...perUser.keys()]
    const people = await readIn<{ id: string; display_name: string | null; full_name: string | null; email: string | null }>(
        admin, "users", "id, display_name, full_name, email", "id", userIds,
    )
    const nameOf = new Map(people.map((p) => [p.id, p.display_name || p.full_name || p.email || "Customer"]))
    const ordersByUser = new Map<string, { orders: number; spend: number }>()
    for (const o of orders) {
        if (!o.user_id || !perUser.has(o.user_id)) continue
        const row = ordersByUser.get(o.user_id) ?? { orders: 0, spend: 0 }
        row.orders++
        row.spend += money(o.total)
        ordersByUser.set(o.user_id, row)
    }
    const customerRows: Row[] = userIds.map((id) => {
        const u = perUser.get(id)!
        const interests = top(u.interests, 2).map(([label]) => label)
        const o = ordersByUser.get(id) ?? { orders: 0, spend: 0 }
        return {
            customer: nameOf.get(id) ?? "Customer",
            interests,
            segment: interests[0] ? `${interests[0]} fans` : "No clear interest yet",
            lastVisit: storeDay(u.last),
            visits: u.sessions.size,
            orders: o.orders,
            spend: round(o.spend, 2),
        }
    })
    const segments = countBy(customerRows, (r) => String(r.segment))
    const customers: CustomersReport = {
        segments: top(segments, 20).map(([segment, n]) => ({
            segment,
            rule: segment === "No clear interest yet" ? "Opted in, but hasn't looked at a book or product yet" : `Opted-in customers who looked at ${segment.replace(/ fans$/, "")} most`,
            customers: n,
        })),
        customers: customerRows,
        interests: top(allInterests, 8).map(([label, n]) => ({ label, value: interestTotal ? round((n / interestTotal) * 100, 1) : 0 })),
    }

    return { overview, traffic, products, customers }
})
