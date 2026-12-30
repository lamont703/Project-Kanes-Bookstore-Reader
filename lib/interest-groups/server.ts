/**
 * Interest groups on the site's server: whether tagging is switched on, the
 * Preview, calls to the interest-sync Edge Function, and the measurement
 * reports (docs/interest-groups-plan.md, sections 3 to 5).
 *
 * Reads use the service role, server-side only. Pages show these to admins
 * only: they hold customers' groups, spending and tracked browsing.
 *
 * Tagging (the Update button, and the automatic removals) runs only when all
 * of these hold:
 *   - INTEREST_TAGGING is "on" in the site's server environment (Vercel),
 *   - the live Privacy Policy has the "Interest groups and our emails" section,
 *   - the interest-sync function is deployed with its own INTEREST_TAGGING on.
 * Until then nothing reaches GoHighLevel. The Preview works regardless: it reads
 * only the database.
 */

import "server-only"

import { createAdminClient } from "@/lib/supabase/admin"
import { getPublishedBlocks } from "@/lib/page-content"
import { periodBounds } from "@/lib/insights/live"
import type { Period } from "@/lib/insights/types"
import {
    planInterestTags,
    type BlockedTag,
    type DesiredTag,
    type StoredTag,
} from "@/supabase/functions/_shared/interest-diff"
import { CREWS, crewTag, genreGroupOf, genreTag, tagLabel } from "./groups"

type Admin = ReturnType<typeof createAdminClient>

const PAID = ["confirmed", "fulfilled"]
const WORDING_HEADING = "Interest groups and our emails"
const DAY = 86_400_000

// ------------------------------------------------------------------ switches

export interface TaggingStatus {
    /** INTEREST_TAGGING=on in the site's environment. */
    switchOn: boolean
    /** The live Privacy Policy has the interest-groups section. */
    wordingLive: boolean
    /** Both: the Update button may call GoHighLevel. */
    canTag: boolean
}

export async function taggingStatus(): Promise<TaggingStatus> {
    const switchOn = process.env.INTEREST_TAGGING === "on"
    let wordingLive = false
    try {
        wordingLive = JSON.stringify(await getPublishedBlocks("privacy-policy")).includes(WORDING_HEADING)
    } catch {
        wordingLive = false
    }
    return { switchOn, wordingLive, canTag: switchOn && wordingLive }
}

export interface SyncResult {
    ok: boolean
    /** Set when tagging is switched off: nothing was sent anywhere. */
    switchedOff?: boolean
    message?: string
    people?: number
    changed?: number
    added?: number
    removed?: number
    blocked?: number
    failed?: number
}

/**
 * Ask interest-sync to update GoHighLevel, for one person or everyone. Does
 * nothing (and says so) while tagging is switched off.
 */
export async function runInterestSync(opts: { userId?: string } = {}): Promise<SyncResult> {
    const status = await taggingStatus()
    if (!status.canTag) {
        return {
            ok: false,
            switchedOff: true,
            message: !status.switchOn
                ? "Tagging is switched off (INTEREST_TAGGING isn't on). Nothing was sent to GoHighLevel."
                : "The interest-groups section isn't on the live Privacy Policy yet. Nothing was sent to GoHighLevel.",
        }
    }
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!url || !key) return { ok: false, message: "The site can't reach the interest-sync function (missing configuration)." }

    try {
        const res = await fetch(`${url}/functions/v1/interest-sync`, {
            method: "POST",
            headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
            body: JSON.stringify(opts.userId ? { user_id: opts.userId } : {}),
            cache: "no-store",
        })
        const body = await res.json().catch(() => ({}))
        if (res.status === 404) return { ok: false, message: "The interest-sync function isn't deployed yet. Nothing was sent to GoHighLevel." }
        if (res.status === 409) return { ok: false, switchedOff: true, message: "Tagging is switched off in the interest-sync function. Nothing was sent to GoHighLevel." }
        if (!res.ok) return { ok: false, message: typeof body?.error === "string" ? body.error : `interest-sync answered ${res.status}` }
        return { ok: true, ...body }
    } catch (e) {
        return { ok: false, message: `Couldn't reach interest-sync: ${(e as Error).message}` }
    }
}

// ------------------------------------------------------------------ reads

async function readAll<T>(make: () => any): Promise<T[]> {
    const out: T[] = []
    for (let from = 0; from < 100_000; from += 1000) {
        const { data, error } = await make().range(from, from + 999)
        if (error) throw new Error(`${error.code ?? ""} ${error.message}`)
        out.push(...(data as T[]))
        if (!data || data.length < 1000) break
    }
    return out
}

async function desiredAll(admin: Admin): Promise<DesiredTag[]> {
    const { data, error } = await admin.rpc("interest_groups_desired", {})
    if (error) throw new Error(`${error.code ?? ""} ${error.message}`)
    return (data ?? []) as DesiredTag[]
}

async function genreNames(admin: Admin): Promise<string[]> {
    const { data } = await admin.from("book_genres").select("name").order("sort_order")
    return (data ?? []).map((g: { name: string }) => g.name)
}

/** Every group's tag and label: the combined genres, then the crews. */
function allGroups(genres: string[]): { tag: string; label: string; kind: "genre" | "crew" }[] {
    const seen = new Set<string>()
    const out: { tag: string; label: string; kind: "genre" | "crew" }[] = []
    for (const g of genres) {
        const tag = genreTag(g)
        if (seen.has(tag)) continue
        seen.add(tag)
        out.push({ tag, label: genreGroupOf(g), kind: "genre" })
    }
    for (const c of CREWS) out.push({ tag: crewTag(c.slug), label: c.name, kind: "crew" })
    return out
}

// ------------------------------------------------------------------ overview + preview

export interface GroupRow {
    group: string
    kind: string
    tag: string
    members: number
    byPurchase: number
    byBrowsing: number
    tagged: number
    toAdd: number
    toRemove: number
}

export interface BlockRow {
    userId: string
    customer: string
    tag: string
    group: string
    since: string
}

export interface InterestOverview {
    groups: GroupRow[]
    people: number
    blocks: BlockRow[]
    lastSynced: string | null
    preview: { people: number; add: number; remove: number }
    status: TaggingStatus
    /** Set when the tables or function aren't there (migration 20261231000001 not run). */
    unavailable?: string
}

export async function getInterestOverview(): Promise<InterestOverview> {
    const admin = createAdminClient()
    const status = await taggingStatus()
    const empty: InterestOverview = { groups: [], people: 0, blocks: [], lastSynced: null, preview: { people: 0, add: 0, remove: 0 }, status }
    try {
        const [desired, stored, blockRows, genres] = await Promise.all([
            desiredAll(admin),
            readAll<StoredTag & { synced_at: string | null }>(() =>
                admin.from("interest_tags").select("user_id, tag, reason, qualified_at, synced_at").order("user_id").order("tag"),
            ),
            readAll<BlockedTag & { created_at: string }>(() =>
                admin.from("interest_tag_blocks").select("user_id, tag, created_at").order("created_at", { ascending: false }),
            ),
            genreNames(admin),
        ])

        const plans = planInterestTags({ desired, stored, blocks: blockRows })
        const toAdd = new Map<string, number>()
        const toRemove = new Map<string, number>()
        for (const p of plans) {
            for (const t of p.add) toAdd.set(t, (toAdd.get(t) ?? 0) + 1)
            for (const t of p.remove) toRemove.set(t, (toRemove.get(t) ?? 0) + 1)
        }

        const count = (rows: { tag: string }[], tag: string) => rows.filter((r) => r.tag === tag).length
        const groups: GroupRow[] = allGroups(genres).map((g) => {
            const mine = desired.filter((d) => d.tag === g.tag)
            return {
                group: g.label,
                kind: g.kind === "genre" ? "Genre" : "Crew",
                tag: g.tag,
                members: mine.length,
                byPurchase: mine.filter((d) => d.reason === "purchase").length,
                byBrowsing: mine.filter((d) => d.reason === "browsing").length,
                tagged: count(stored, g.tag),
                toAdd: toAdd.get(g.tag) ?? 0,
                toRemove: toRemove.get(g.tag) ?? 0,
            }
        })

        let blocks: BlockRow[] = []
        if (blockRows.length) {
            const ids = [...new Set(blockRows.map((b) => b.user_id))]
            const { data: people } = await admin.from("users").select("id, display_name, full_name, email").in("id", ids)
            const nameOf = new Map(
                (people ?? []).map((p: { id: string; display_name: string | null; full_name: string | null; email: string | null }) => [
                    p.id,
                    p.display_name || p.full_name || p.email || "Customer",
                ]),
            )
            blocks = blockRows.map((b) => ({
                userId: b.user_id,
                customer: nameOf.get(b.user_id) ?? "Customer",
                tag: b.tag,
                group: tagLabel(b.tag, genres),
                since: b.created_at,
            }))
        }

        const synced = stored.map((s) => s.synced_at).filter((s): s is string => !!s).sort()
        return {
            groups,
            people: new Set(desired.map((d) => d.user_id)).size,
            blocks,
            lastSynced: synced.at(-1) ?? null,
            preview: {
                people: plans.filter((p) => p.add.length || p.remove.length).length,
                add: plans.reduce((n, p) => n + p.add.length, 0),
                remove: plans.reduce((n, p) => n + p.remove.length, 0),
            },
            status,
        }
    } catch (e) {
        return { ...empty, unavailable: (e as Error).message }
    }
}

// ------------------------------------------------------------------ measurement

interface OrderRow {
    id: string
    user_id: string | null
    total: number
    placed_at: string
}

/** What each group spends in the period (plan section 5.3). */
export interface GroupSpendRow {
    group: string
    kind: string
    members: number
    buyers: number
    orders: number
    spend: number
    spendPerMember: number | null
    ordersPerMember: number | null
}

export async function getGroupSpend(period: Period): Promise<GroupSpendRow[] | null> {
    const admin = createAdminClient()
    try {
        const { start, end } = periodBounds(period)
        const [desired, genres, orders] = await Promise.all([
            desiredAll(admin),
            genreNames(admin),
            readAll<OrderRow>(() =>
                admin.from("orders").select("id, user_id, total, placed_at").in("status", PAID).gte("placed_at", start).lt("placed_at", end).order("placed_at"),
            ),
        ])
        return allGroups(genres)
            .map((g) => {
                const members = desired.filter((d) => d.tag === g.tag)
                // A purchase-based member counts from their first purchase in the
                // group; a browsing-based member counts for the whole period.
                const since = new Map(members.map((m) => [m.user_id, m.reason === "purchase" ? m.qualified_at : ""]))
                const theirs = orders.filter((o) => o.user_id && since.has(o.user_id) && o.placed_at >= (since.get(o.user_id) ?? ""))
                const spend = theirs.reduce((n, o) => n + Number(o.total ?? 0), 0)
                return {
                    group: g.label,
                    kind: g.kind === "genre" ? "Genre" : "Crew",
                    members: members.length,
                    buyers: new Set(theirs.map((o) => o.user_id)).size,
                    orders: theirs.length,
                    spend,
                    spendPerMember: members.length ? spend / members.length : null,
                    ordersPerMember: members.length ? theirs.length / members.length : null,
                }
            })
            .filter((r) => r.members > 0)
    } catch {
        return null
    }
}

/** Who comes back (plan section 5.2). Readers only, from orders, plus linked visits. */
export interface ReturningReport {
    firstTime: number
    repeat: number
    goneQuiet: number
    months: { month: string; newBuyers: number; returningBuyers: number }[]
    /** False when the tracking tables aren't readable: "gone quiet" then uses orders only. */
    usedVisits: boolean
}

export async function getReturning(now = new Date()): Promise<ReturningReport | null> {
    const admin = createAdminClient()
    try {
        const readers = await readAll<{ id: string }>(() => admin.from("users").select("id").eq("role", "reader").order("id"))
        const readerIds = new Set(readers.map((r) => r.id))
        const orders = (
            await readAll<OrderRow>(() => admin.from("orders").select("id, user_id, total, placed_at").in("status", PAID).order("placed_at"))
        ).filter((o) => o.user_id && readerIds.has(o.user_id))

        const quietSince = new Date(now.getTime() - 90 * DAY).toISOString()
        let recentVisitors = new Set<string>()
        let usedVisits = true
        try {
            const visits = await readAll<{ analytics_visitors: { user_id: string | null } | null }>(() =>
                admin.from("analytics_sessions").select("analytics_visitors!inner(user_id)").gte("started_at", quietSince).not("analytics_visitors.user_id", "is", null).order("id"),
            )
            recentVisitors = new Set(visits.map((v) => v.analytics_visitors?.user_id).filter((u): u is string => !!u))
        } catch {
            usedVisits = false
        }

        const byUser = new Map<string, OrderRow[]>()
        for (const o of orders) byUser.set(o.user_id!, [...(byUser.get(o.user_id!) ?? []), o])

        let firstTime = 0
        let repeat = 0
        let goneQuiet = 0
        const firstOrder = new Map<string, string>()
        for (const [user, list] of byUser) {
            firstOrder.set(user, list[0].placed_at)
            const last = list[list.length - 1].placed_at
            if (last < quietSince && !recentVisitors.has(user)) goneQuiet++
            else if (list.length === 1) firstTime++
            else repeat++
        }

        const monthKey = (ts: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit" }).format(new Date(ts))
        const months: ReturningReport["months"] = []
        for (let i = 5; i >= 0; i--) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 15)
            const key = monthKey(d.toISOString())
            const buyers = new Set(orders.filter((o) => monthKey(o.placed_at) === key).map((o) => o.user_id!))
            let newBuyers = 0
            for (const b of buyers) if (monthKey(firstOrder.get(b)!) === key) newBuyers++
            months.push({ month: `${key}-01`, newBuyers, returningBuyers: buyers.size - newBuyers })
        }
        return { firstTime, repeat, goneQuiet, months, usedVisits }
    } catch {
        return null
    }
}

/** What people look at against what sells, by genre group and by crew (plan section 5.1). */
export interface LookVsSellRow {
    group: string
    views: number | null
    addToCart: number | null
    unitsSold: number
    revenue: number
    soldPerView: number | null
}

export async function getLookVsSell(period: Period, opts: { withTracking: boolean }): Promise<{ genres: LookVsSellRow[]; crews: LookVsSellRow[] } | null> {
    const admin = createAdminClient()
    try {
        const { start, end } = periodBounds(period)
        const [books, characters, items] = await Promise.all([
            readAll<{ id: string; genre: string | null }>(() => admin.from("books").select("id, genre").eq("product_type", "book").order("id")),
            readAll<{ book_id: string; crew_slug: string }>(() => admin.from("book_characters").select("book_id, crew_slug").order("book_id")),
            readAll<{ book_id: string; quantity: number; unit_price: number; orders: { status: string; placed_at: string } }>(() =>
                admin
                    .from("order_items")
                    .select("book_id, quantity, unit_price, orders!inner(status, placed_at)")
                    .in("orders.status", PAID)
                    .gte("orders.placed_at", start)
                    .lt("orders.placed_at", end)
                    .order("id"),
            ),
        ])

        let events: { name: string; book_id: string }[] | null = null
        if (opts.withTracking) {
            try {
                events = await readAll(() =>
                    admin.from("analytics_events").select("name, book_id").in("name", ["item_view", "add_to_cart"]).not("book_id", "is", null).gte("occurred_at", start).lt("occurred_at", end).order("id"),
                )
            } catch {
                events = null
            }
        }

        const genreOf = new Map(books.map((b) => [b.id, b.genre ? genreGroupOf(b.genre) : null]))
        const crewsOf = new Map<string, Set<string>>()
        for (const c of characters) crewsOf.set(c.book_id, (crewsOf.get(c.book_id) ?? new Set()).add(c.crew_slug))

        const build = (groupsOf: (bookId: string) => string[], labels: string[]): LookVsSellRow[] => {
            const rows = new Map<string, LookVsSellRow>(labels.map((l) => [l, { group: l, views: events ? 0 : null, addToCart: events ? 0 : null, unitsSold: 0, revenue: 0, soldPerView: null }]))
            const row = (g: string) => {
                if (!rows.has(g)) rows.set(g, { group: g, views: events ? 0 : null, addToCart: events ? 0 : null, unitsSold: 0, revenue: 0, soldPerView: null })
                return rows.get(g)!
            }
            for (const e of events ?? []) {
                for (const g of groupsOf(e.book_id)) {
                    const r = row(g)
                    if (e.name === "item_view") r.views = (r.views ?? 0) + 1
                    else r.addToCart = (r.addToCart ?? 0) + 1
                }
            }
            for (const i of items) {
                for (const g of groupsOf(i.book_id)) {
                    const r = row(g)
                    r.unitsSold += Number(i.quantity ?? 0)
                    r.revenue += Number(i.quantity ?? 0) * Number(i.unit_price ?? 0)
                }
            }
            for (const r of rows.values()) r.soldPerView = r.views ? (r.unitsSold / r.views) * 100 : null
            return [...rows.values()]
        }

        const crewName = new Map(CREWS.map((c) => [c.slug, c.name as string]))
        return {
            genres: build((id) => (genreOf.get(id) ? [genreOf.get(id)!] : []), [...new Set([...genreOf.values()].filter((g): g is string => !!g))]),
            crews: build((id) => [...(crewsOf.get(id) ?? [])].map((s) => crewName.get(s) ?? s), CREWS.map((c) => c.name)),
        }
    } catch {
        return null
    }
}

/** Each logged send and what followed it (plan section 5.4). */
export interface EmailSendRow {
    id: number
    sentAt: string
    group: string
    tag: string
    campaign: string
    recipients: number | null
    opened: number | null
    clicked: number | null
    ordersBefore: number
    ordersAfter: number
    salesBefore: number
    salesAfter: number
    visits: number | null
    ordersFromVisits: number | null
    note: string | null
}

export async function getEmailSends(period: Period): Promise<{ sends: EmailSendRow[]; groups: { tag: string; label: string }[] } | null> {
    const admin = createAdminClient()
    try {
        const { start, end } = periodBounds(period)
        const [sends, desired, genres] = await Promise.all([
            readAll<{ id: number; tag: string; campaign: string; sent_at: string; recipients: number | null; opened: number | null; clicked: number | null; note: string | null }>(() =>
                admin.from("email_sends").select("id, tag, campaign, sent_at, recipients, opened, clicked, note").gte("sent_at", start).lt("sent_at", end).order("sent_at", { ascending: false }),
            ),
            desiredAll(admin),
            genreNames(admin),
        ])
        const groups = allGroups(genres).map((g) => ({ tag: g.tag, label: `${g.label} (${g.kind})` }))
        if (!sends.length) return { sends: [], groups }

        const earliest = new Date(Math.min(...sends.map((s) => Date.parse(s.sent_at))) - 14 * DAY).toISOString()
        const latest = new Date(Math.max(...sends.map((s) => Date.parse(s.sent_at))) + 14 * DAY).toISOString()
        const orders = await readAll<OrderRow>(() =>
            admin.from("orders").select("id, user_id, total, placed_at").in("status", PAID).gte("placed_at", earliest).lt("placed_at", latest).order("placed_at"),
        )

        const rows: EmailSendRow[] = []
        for (const s of sends) {
            const members = new Set(desired.filter((d) => d.tag === s.tag).map((d) => d.user_id))
            const sent = Date.parse(s.sent_at)
            const mine = orders.filter((o) => o.user_id && members.has(o.user_id))
            const before = mine.filter((o) => Date.parse(o.placed_at) >= sent - 14 * DAY && Date.parse(o.placed_at) < sent)
            const after = mine.filter((o) => Date.parse(o.placed_at) >= sent && Date.parse(o.placed_at) < sent + 14 * DAY)

            let visits: number | null = null
            let ordersFromVisits: number | null = null
            try {
                const sessions = await readAll<{ started_at: string; analytics_visitors: { user_id: string | null } | null }>(() =>
                    admin
                        .from("analytics_sessions")
                        .select("started_at, analytics_visitors!inner(user_id)")
                        .eq("utm_campaign", s.campaign)
                        .gte("started_at", s.sent_at)
                        .order("id"),
                )
                visits = sessions.length
                const firstVisit = new Map<string, number>()
                for (const v of sessions) {
                    const u = v.analytics_visitors?.user_id
                    if (u && !firstVisit.has(u)) firstVisit.set(u, Date.parse(v.started_at))
                }
                ordersFromVisits = orders.filter((o) => {
                    const t = o.user_id ? firstVisit.get(o.user_id) : undefined
                    return t !== undefined && Date.parse(o.placed_at) >= t && Date.parse(o.placed_at) < t + 7 * DAY
                }).length
            } catch {
                visits = null
                ordersFromVisits = null
            }

            const sum = (list: OrderRow[]) => list.reduce((n, o) => n + Number(o.total ?? 0), 0)
            rows.push({
                id: s.id,
                sentAt: s.sent_at,
                group: tagLabel(s.tag, genres),
                tag: s.tag,
                campaign: s.campaign,
                recipients: s.recipients,
                opened: s.opened,
                clicked: s.clicked,
                ordersBefore: before.length,
                ordersAfter: after.length,
                salesBefore: sum(before),
                salesAfter: sum(after),
                visits,
                ordersFromVisits,
                note: s.note,
            })
        }
        return { sends: rows, groups }
    } catch {
        return null
    }
}
