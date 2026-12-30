/**
 * The site search report, read from search_log (docs/site-search-report-plan.md).
 *
 * Admins only: the effective role is checked, so View As a non-admin sees
 * nothing from here, and employees keep the sample "don't carry it" list until
 * KD decides otherwise. Returns null when the viewer isn't an admin, the table
 * can't be read, or nothing was searched in the period. The pages then show
 * what they showed before (sample numbers, or the old "search" events).
 *
 * Statuses, per search:
 *   Found        books were shown
 *   Merch only   no books, but merch matched
 *   Other genre  nothing in the chosen genre, but the store has it elsewhere
 *   Not carried  nothing in the store matches: a stocking idea
 * A term's status and "Results found" come from its latest search without a
 * genre filter, or, if it was only ever searched within a genre, its latest.
 */

import "server-only"

import { cache } from "react"
import { createAdminClient } from "@/lib/supabase/admin"
import { getEffectiveRole } from "@/lib/current-role"
import { periodBounds } from "./live"
import { statusOf } from "@/lib/search/catalog-search"
import { STORE_TIME_ZONE, type Period, type Row } from "./types"

/** "2026-12-30 14:00" in store time: readable, and it sorts as text. Searches are saved to the hour. */
const hourFmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: STORE_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
})
function storeHourLabel(ts: string): string {
    const p = Object.fromEntries(hourFmt.formatToParts(new Date(ts)).map((x) => [x.type, x.value]))
    return `${p.year}-${p.month}-${p.day} ${p.hour}:00`
}

export type { SearchStatus } from "@/lib/search/catalog-search"

export interface SearchLogReport {
    total: number
    /** Searches by visitors who hadn't said yes to Analytics. */
    withoutTracking: number
    /** Searches saved to an account (signed in, Marketing on). */
    named: number
    /** Searches not saved because they looked like personal details. */
    hidden: number
    /** One row per term: term, searches, results, inGenre, status, lastSearched. */
    terms: Row[]
    /** Searches saved to an account, newest first: customer, term, results, status, when. */
    byCustomer: Row[]
}

interface LogRow {
    id: number
    searched_at: string
    term: string
    genre: string | null
    results: number
    merch_matches: number
    carried: boolean
    consented: boolean
    user_id: string | null
}

const PAGE = 1000
const CAP = 100_000


export const getSearchLog = cache(async (period: Period): Promise<SearchLogReport | null> => {
    if ((await getEffectiveRole()) !== "admin") return null
    try {
        const admin = createAdminClient()
        const { start, end } = periodBounds(period)

        const rows: LogRow[] = []
        for (let from = 0; from < CAP; from += PAGE) {
            const { data, error } = await admin
                .from("search_log")
                .select("id, searched_at, term, genre, results, merch_matches, carried, consented, user_id")
                .gte("searched_at", start)
                .lt("searched_at", end)
                .order("id", { ascending: true })
                .range(from, from + PAGE - 1)
            if (error) return null
            rows.push(...((data ?? []) as LogRow[]))
            if (!data || data.length < PAGE) break
        }
        if (!rows.length) return null

        const { data: hiddenDays } = await admin
            .from("search_log_hidden")
            .select("day, count")
            .gte("day", period.from)
            .lte("day", period.to)
        const hidden = (hiddenDays ?? []).reduce((a, d) => a + Number(d.count), 0)

        // Rows are in id order, so a later row always replaces an earlier one.
        const byTerm = new Map<string, { searches: number; last: string; plain: LogRow | null; any: LogRow }>()
        for (const r of rows) {
            const t = byTerm.get(r.term)
            if (!t) {
                byTerm.set(r.term, { searches: 1, last: r.searched_at, plain: r.genre ? null : r, any: r })
                continue
            }
            t.searches++
            t.any = r
            if (!r.genre) t.plain = r
            if (r.searched_at > t.last) t.last = r.searched_at
        }
        const terms: Row[] = [...byTerm.entries()].map(([term, t]) => {
            const basis = t.plain ?? t.any
            return {
                term,
                searches: t.searches,
                results: basis.results,
                inGenre: t.plain ? null : basis.genre,
                status: statusOf(basis),
                lastSearched: storeHourLabel(t.last),
            }
        })

        const named = rows.filter((r) => r.user_id)
        const userIds = [...new Set(named.map((r) => r.user_id as string))]
        const nameOf = new Map<string, string>()
        for (let i = 0; i < userIds.length; i += 200) {
            const { data } = await admin
                .from("users")
                .select("id, display_name, full_name, email")
                .in("id", userIds.slice(i, i + 200))
            for (const p of data ?? []) nameOf.set(p.id, p.display_name || p.full_name || p.email || "Customer")
        }
        const byCustomer: Row[] = named
            .slice()
            .reverse()
            .slice(0, 1000)
            .map((r) => ({
                customer: nameOf.get(r.user_id as string) ?? "Customer",
                term: r.term,
                results: r.results,
                status: statusOf(r),
                when: storeHourLabel(r.searched_at),
            }))

        return {
            total: rows.length,
            withoutTracking: rows.filter((r) => !r.consented).length,
            named: named.length,
            hidden,
            terms,
            byCustomer,
        }
    } catch {
        return null
    }
})

/** The rows the Traffic report (and its CSV) has always carried, from the log. */
export function searchRowsForTraffic(report: SearchLogReport): Row[] {
    return report.terms
        .slice()
        .sort((a, b) => Number(b.searches) - Number(a.searches))
        .map((t) => ({ term: t.term, searches: t.searches, results: t.results, status: t.status }))
}
