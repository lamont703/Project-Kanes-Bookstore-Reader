/**
 * Keeps ghl_email_stats up to date from GoHighLevel (docs/email-numbers-plan.md).
 *
 * All GoHighLevel calls go through the read-only email-stats Edge Function,
 * where the key lives; the site only stores what it returns. Callers must
 * have checked that the viewer is a real admin (not View As).
 *
 * A refresh:
 *   1. lists Kane's bulk emails (and any email campaigns), stopping at the
 *      first already-stored email that has settled (completed 30+ days ago),
 *   2. saves new emails and updates the details of known ones, never touching
 *      their numbers or an admin's Include / Leave out choice,
 *   3. fetches totals for at most 10 emails that are due (rules.dueForStats),
 *      and re-applies the marketing rules with the new "sent" count.
 */

import "server-only"

import { createAdminClient } from "@/lib/supabase/admin"
import { classify, dueForStats, MAX_FETCH, SETTLE_DAYS } from "./rules"

type Source = "bulk-actions" | "email-campaigns"

interface ListedEmail {
    source: Source
    id: string | null
    rowId: string | null
    name: string | null
    subject: string | null
    status: string | null
    completedAt: string | null
    createdAt: string | null
    deleted: boolean
}

interface Stats {
    sent: number; accepted: number; delivered: number; opened: number; clicked: number; unsubscribed: number
    complained: number; hardBounced: number; softBounced: number; rejected: number; failed: number; replied: number
}

interface StoredRow {
    id: number
    ghl_source: Source
    ghl_source_id: string
    ghl_row_id: string | null
    subject: string | null
    status: string | null
    completed_at: string | null
    stats_fetched_at: string | null
}

export interface RefreshResult {
    ok: boolean
    listed: number
    newEmails: number
    fetched: number
    stillDue: number
    message?: string
}

async function callFunction(body: unknown): Promise<{ status: number; body: any }> {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!url || !key) return { status: 0, body: { error: "The site can't reach the email-stats function (missing configuration)." } }
    const res = await fetch(`${url}/functions/v1/email-stats`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
    })
    return { status: res.status, body: await res.json().catch(() => ({})) }
}

const allZero = (s: Stats) => Object.values(s).every((v) => v === 0)

const toRow = (s: Stats) => ({
    sent: s.sent, accepted: s.accepted, delivered: s.delivered, opened: s.opened, clicked: s.clicked,
    unsubscribed: s.unsubscribed, complained: s.complained, hard_bounced: s.hardBounced, soft_bounced: s.softBounced,
    rejected: s.rejected, failed: s.failed, replied: s.replied,
})

export async function refreshEmailStats(opts: { maxFetch?: number } = {}): Promise<RefreshResult> {
    const result: RefreshResult = { ok: true, listed: 0, newEmails: 0, fetched: 0, stillDue: 0 }
    const admin = createAdminClient()

    const readStored = async (): Promise<StoredRow[]> => {
        const { data, error } = await admin
            .from("ghl_email_stats")
            .select("id, ghl_source, ghl_source_id, ghl_row_id, subject, status, completed_at, stats_fetched_at")
            .order("id")
            .limit(5000)
        if (error) throw new Error(error.message)
        return (data ?? []) as StoredRow[]
    }

    try {
        // 1. List.
        const before = await readStored()
        const known = before.map((r) => r.ghl_source_id)
        const settled = new Date(Date.now() - SETTLE_DAYS * 86_400_000).toISOString()
        const list = await callFunction(before.length ? { action: "list", known, stopAtKnownBefore: settled } : { action: "list" })
        if (list.status === 404) return { ...result, ok: false, message: "The email-stats function isn't deployed." }
        if (list.status !== 200) return { ...result, ok: false, message: typeof list.body?.error === "string" ? list.body.error : `email-stats answered ${list.status}` }

        // 2. Save.
        // A campaign whose totals turned out to need its row id keeps that id (step 3).
        const campaignIdByRow = new Map(before.filter((r) => r.ghl_source === "email-campaigns" && r.ghl_row_id).map((r) => [r.ghl_row_id!, r.ghl_source_id]))
        const listed = ([...(list.body.emails ?? []), ...(list.body.campaigns ?? [])] as ListedEmail[])
            .map((e) => (e.source === "email-campaigns" && e.rowId && campaignIdByRow.has(e.rowId) ? { ...e, id: campaignIdByRow.get(e.rowId)! } : e))
            .filter((e) => e.id)
        result.listed = listed.length
        const knownSet = new Set(before.map((r) => `${r.ghl_source}|${r.ghl_source_id}`))
        result.newEmails = listed.filter((e) => !knownSet.has(`${e.source}|${e.id}`)).length
        if (listed.length) {
            const { error } = await admin.from("ghl_email_stats").upsert(
                listed.map((e) => ({
                    ghl_source: e.source,
                    ghl_source_id: e.id,
                    ghl_row_id: e.rowId,
                    name: e.name,
                    subject: e.subject,
                    status: e.status,
                    completed_at: e.completedAt,
                    // A row in the list that's marked deleted is kept, just never shown.
                    ...(e.deleted ? { status: "deleted" } : {}),
                })),
                { onConflict: "ghl_source,ghl_source_id" },
            )
            if (error) throw new Error(error.message)
        }
        const problems = [list.body.error, list.body.campaignsError].filter((x) => typeof x === "string")

        // 3. Totals.
        const stored = await readStored()
        const due = dueForStats(stored, Date.now(), opts.maxFetch ?? MAX_FETCH)
        result.stillDue = Math.max(0, dueForStats(stored, Date.now(), 100_000).length - due.length)
        if (due.length) {
            const stats = await callFunction({ action: "stats", items: due.map((r) => ({ source: r.ghl_source, id: r.ghl_source_id })) })
            if (stats.status !== 200) {
                problems.push(typeof stats.body?.error === "string" ? stats.body.error : `email-stats answered ${stats.status}`)
            } else {
                const byId = new Map<string, { stats?: Stats; error?: string }>(
                    (stats.body.results ?? []).map((r: any) => [`${r.source}|${r.id}`, r]),
                )
                for (const row of due) {
                    const got = byId.get(`${row.ghl_source}|${row.ghl_source_id}`)
                    if (!got?.stats) { if (got?.error) problems.push(`${row.subject ?? "An email"}: ${got.error}`); continue }
                    let s = got.stats
                    let sourceId = row.ghl_source_id
                    // Email campaigns: which id the totals need is untested (none existed on
                    // 2026-12-30). Try sourceId first, then the row's own id, keep the non-zero one.
                    if (row.ghl_source === "email-campaigns" && allZero(s) && row.ghl_row_id && row.ghl_row_id !== row.ghl_source_id) {
                        const alt = await callFunction({ action: "stats", items: [{ source: row.ghl_source, id: row.ghl_row_id }] })
                        const altStats: Stats | undefined = alt.body?.results?.[0]?.stats
                        if (alt.status === 200 && altStats && !allZero(altStats)) { s = altStats; sourceId = row.ghl_row_id }
                    }
                    const rules = classify({ subject: row.subject, status: row.status, sent: s.sent })
                    const { error } = await admin
                        .from("ghl_email_stats")
                        .update({
                            ...toRow(s),
                            ghl_source_id: sourceId,
                            stats_fetched_at: new Date().toISOString(),
                            is_marketing: rules.isMarketing,
                            excluded_reason: rules.reason,
                        })
                        .eq("id", row.id)
                    if (error) problems.push(`${row.subject ?? "An email"}: couldn't save (${error.message})`)
                    else result.fetched++
                }
            }
        }
        if (problems.length) result.message = problems.slice(0, 3).join(" · ")
        return result
    } catch (e) {
        return { ...result, ok: false, message: (e as Error).message }
    }
}

// Opening the Email page refreshes in the background, at most this often per server instance.
const AUTO_EVERY_MS = 5 * 60_000
let lastAuto = 0

/** For after(): refresh unless one ran on this server in the last few minutes. */
export async function autoRefreshEmailStats(): Promise<void> {
    if (Date.now() - lastAuto < AUTO_EVERY_MS) return
    lastAuto = Date.now()
    const r = await refreshEmailStats()
    if (!r.ok || r.message) console.error(`[email-stats] background refresh: ${r.message ?? "failed"}`)
}
