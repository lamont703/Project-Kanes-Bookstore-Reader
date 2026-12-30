/**
 * Builds the Email page's report from stored ghl_email_stats rows
 * (docs/email-numbers-plan.md). GoHighLevel gives totals per email, not per
 * day, so an email's numbers belong to the store day it was completed on.
 * Plain functions, no server imports, so scripts/test-email-stats.ts can run them.
 */

import { effectiveMarketing, isShown, rate } from "./rules"
import { addDays, STORE_TIME_ZONE, type Kpi, type Period, type Row } from "@/lib/insights/types"

export interface EmailStatsRow {
    id: number
    ghl_source: "bulk-actions" | "email-campaigns"
    name: string | null
    subject: string | null
    status: string | null
    completed_at: string | null
    sent: number | null
    accepted: number | null
    delivered: number | null
    opened: number | null
    clicked: number | null
    unsubscribed: number | null
    complained: number | null
    hard_bounced: number | null
    soft_bounced: number | null
    rejected: number | null
    failed: number | null
    replied: number | null
    stats_fetched_at: string | null
    is_marketing: boolean
    excluded_reason: string | null
    include_override: boolean | null
}

export interface EmailStatsReport {
    /** Any stored email, any period, has numbers: false until the first refresh has fetched some. */
    hasAny: boolean
    sent: Kpi
    opened: Kpi
    clicked: Kpi
    unsubscribed: Kpi
    delivered: number
    hardBounced: number
    softBounced: number
    complained: number
    replied: number
    openRate: number
    clickRate: number
    /** True when every counted email with numbers shows 0 clicks (reason unknown, 2026-12-30). */
    clicksAllZero: boolean
    /** Counted emails completed in the period, newest first. */
    emails: Row[]
    /** Shown emails left out in the period, newest first, with their reason. */
    notCounted: Row[]
    /** Emails in the period whose numbers haven't been fetched yet. */
    waiting: number
    campaignsListed: number
    /** Newest stats_fetched_at across all rows, ISO, or null. */
    lastFetched: string | null
}

const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: STORE_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" })
const whenFmt = new Intl.DateTimeFormat("en-US", { timeZone: STORE_TIME_ZONE, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
export const storeDay = (ts: string) => dayFmt.format(new Date(ts))
export const storeWhen = (ts: string) => whenFmt.format(new Date(ts))

const n = (v: number | null) => v ?? 0
const sumOf = (rows: EmailStatsRow[], k: keyof EmailStatsRow) => rows.reduce((a, r) => a + n(r[k] as number | null), 0)

/** Emails completed on store days from..to, inclusive. */
function inRange(rows: EmailStatsRow[], from: string, to: string) {
    return rows.filter((r) => {
        if (!r.completed_at) return false
        const day = storeDay(r.completed_at)
        return day >= from && day <= to
    })
}

export function toTableRow(r: EmailStatsRow, reason?: string | null): Row {
    return {
        id: r.id,
        subject: r.subject ?? r.name ?? "(no subject)",
        sentOn: r.completed_at ? storeDay(r.completed_at) : "",
        sent: n(r.sent),
        delivered: n(r.delivered),
        opened: n(r.opened),
        openRate: Math.round(rate(n(r.opened), n(r.delivered)) * 10) / 10,
        clicked: n(r.clicked),
        unsubscribed: n(r.unsubscribed),
        bounced: n(r.hard_bounced) + n(r.soft_bounced),
        complaints: n(r.complained),
        numbersAsOf: r.stats_fetched_at ? storeWhen(r.stats_fetched_at) : "Not yet",
        kind: r.ghl_source === "email-campaigns" ? "Email campaign" : "Bulk email",
        ...(reason !== undefined ? { reason: reason ?? "" } : {}),
        override: r.include_override === null ? "" : r.include_override ? "include" : "leave-out",
    }
}

/** The period's report from all stored rows. Exported for scripts/test-email-stats.ts. */
export function buildEmailStatsReport(all: EmailStatsRow[], period: Pick<Period, "from" | "to" | "days">): EmailStatsReport {
    const shown = all.filter((r) => isShown(r))
    const fetched = (r: EmailStatsRow) => !!r.stats_fetched_at
    const counted = (rows: EmailStatsRow[]) => rows.filter((r) => fetched(r) && effectiveMarketing(r).counted)

    const cur = inRange(shown, period.from, period.to)
    const prev = inRange(shown, addDays(period.from, -period.days), addDays(period.from, -1))
    const curCounted = counted(cur).sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? ""))
    const prevCounted = counted(prev)
    const chrono = [...curCounted].reverse()

    const kpi = (k: keyof EmailStatsRow): Kpi => ({ value: sumOf(curCounted, k), previous: sumOf(prevCounted, k), trend: chrono.map((r) => n(r[k] as number | null)) })
    const delivered = sumOf(curCounted, "delivered")
    const withNumbers = counted(shown)
    const fetchTimes = all.map((r) => r.stats_fetched_at).filter((x): x is string => !!x).sort()

    return {
        hasAny: all.some((r) => !!r.stats_fetched_at),
        sent: kpi("sent"),
        opened: kpi("opened"),
        clicked: kpi("clicked"),
        unsubscribed: kpi("unsubscribed"),
        delivered,
        hardBounced: sumOf(curCounted, "hard_bounced"),
        softBounced: sumOf(curCounted, "soft_bounced"),
        complained: sumOf(curCounted, "complained"),
        replied: sumOf(curCounted, "replied"),
        openRate: rate(sumOf(curCounted, "opened"), delivered),
        clickRate: rate(sumOf(curCounted, "clicked"), delivered),
        clicksAllZero: withNumbers.length > 0 && withNumbers.every((r) => n(r.clicked) === 0),
        emails: curCounted.map((r) => toTableRow(r)),
        notCounted: cur
            .filter((r) => fetched(r) && !effectiveMarketing(r).counted)
            .sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? ""))
            .map((r) => toTableRow(r, effectiveMarketing(r).reason)),
        waiting: cur.filter((r) => !fetched(r)).length,
        campaignsListed: all.filter((r) => r.ghl_source === "email-campaigns").length,
        lastFetched: fetchTimes.length ? fetchTimes[fetchTimes.length - 1] : null,
    }
}

/** The Email report for the whole-report CSV export. */
export function emailStatsForExport(r: EmailStatsReport): Record<string, unknown> {
    return {
        sent: r.sent,
        opened: r.opened,
        clicked: r.clicked,
        unsubscribed: r.unsubscribed,
        delivered: r.delivered,
        openRatePercent: Math.round(r.openRate * 10) / 10,
        clickRatePercent: Math.round(r.clickRate * 10) / 10,
        hardBounces: r.hardBounced,
        softBounces: r.softBounced,
        complaints: r.complained,
        replies: r.replied,
        emails: r.emails.map(({ id: _id, override: _o, ...rest }) => rest),
        notCounted: r.notCounted.map(({ id: _id, override: _o, ...rest }) => rest),
    }
}
