/**
 * Checks for the GoHighLevel email numbers (docs/email-numbers-plan.md).
 *
 *   npx tsx scripts/test-email-stats.ts          rules, overrides, refresh choice, rates, report
 *   npx tsx scripts/test-email-stats.ts --live   also calls the deployed email-stats function
 *                                                (read-only: lists emails and reads 10 totals;
 *                                                nothing is written anywhere)
 *
 * The offline checks use the totals GoHighLevel returned on 2026-12-30 for
 * Kane's 10 newest completed bulk emails.
 */

import { readFileSync } from "node:fs"
import {
    classify, dueForStats, effectiveMarketing, isFollowUpSubject, isShown, normalizeSubject, rate,
    REASON_ADMIN, REASON_FOLLOW_UP, REASON_SMALL,
} from "../lib/email-stats/rules"
import { buildEmailStatsReport, storeDay, type EmailStatsRow } from "../lib/email-stats/report"

let failed = 0
let passed = 0
function check(name: string, ok: boolean, detail?: unknown) {
    if (ok) passed++
    else { failed++; console.log(`FAIL ${name}`, detail ?? "") }
}

// The 10 emails tested on 2026-12-30: subject, completed (UTC), sent, delivered, opened, unsubscribed, hard bounces.
const REAL: [string, string, number, number, number, number, number][] = [
    ["😎Kane's Komet Book Club Member Benefits", "2026-12-29T18:00:00Z", 84, 83, 28, 0, 1],
    ["🧩 CHARACTER SPOTLIGHT: Sandy Cozier", "2026-12-28T18:00:00Z", 84, 83, 39, 0, 1],
    ["😎 How Did You Like it? 😎", "2026-12-28T15:00:00Z", 4, 4, 3, 0, 0],
    ["🤩 More Funk Items Available at Kane's Komet Bookstore", "2026-12-27T18:00:00Z", 84, 83, 28, 0, 1],
    ["🥷🏿Toni at Random Available at Kane's Komet Bookstore", "2026-12-25T18:00:00Z", 84, 83, 29, 0, 1],
    ["😎Kane's Komet Book Club Member Benefits", "2026-12-22T18:00:00Z", 85, 84, 33, 1, 1],
    ["🧩 CHARACTER SPOTLIGHT: Saab Jeannot", "2026-12-21T18:00:00Z", 85, 84, 40, 0, 1],
    ["😎 How Did You Like it? 😎", "2026-12-20T16:00:00Z", 1, 1, 0, 0, 0],
    ["📦Your Package Is On The Way📦", "2026-12-20T15:00:00Z", 3, 3, 3, 0, 0],
    ["😎Thank You For Your Purchase😎", "2026-12-20T14:00:00Z", 3, 3, 3, 0, 0],
]

function row(i: number, over: Partial<EmailStatsRow> = {}): EmailStatsRow {
    const [subject, completed, sent, delivered, opened, unsub, hard] = REAL[i]
    const rules = classify({ subject, status: "complete", sent })
    return {
        id: i + 1, ghl_source: "bulk-actions", name: subject, subject, status: "complete", completed_at: completed,
        sent, accepted: sent, delivered, opened, clicked: 0, unsubscribed: unsub, complained: 0, hard_bounced: hard,
        soft_bounced: 0, rejected: 0, failed: 0, replied: 0, stats_fetched_at: "2026-12-30T03:00:00Z",
        is_marketing: rules.isMarketing, excluded_reason: rules.reason, include_override: null, ...over,
    }
}

// ---- subjects
check("emoji and punctuation dropped", normalizeSubject("😎Thank You For Your Purchase😎") === "thank you for your purchase", normalizeSubject("😎Thank You For Your Purchase😎"))
check("follow-up: package", isFollowUpSubject("📦Your Package Is On The Way📦"))
check("follow-up: thank you", isFollowUpSubject("😎Thank You For Your Purchase😎"))
check("follow-up: how did you like it", isFollowUpSubject("😎 How Did You Like it? 😎"))
check("follow-up: working on orders", isFollowUpSubject("We’re Working On Your Orders!"))
check("marketing subject isn't a follow-up", !isFollowUpSubject("😎Kane's Komet Book Club Member Benefits"))
check("a subject merely containing a follow-up phrase isn't one", !isFollowUpSubject("Thank You For Your Purchase of the new Komet Card set: 20% off"))

// ---- the rules against the 10 real emails
const expected = [true, true, false, true, true, true, true, false, false, false]
REAL.forEach(([subject, , sent], i) => {
    const c = classify({ subject, status: "complete", sent })
    check(`rules: ${subject} (${sent})`, c.isMarketing === expected[i], c)
})
check("follow-up reason wins over small send", classify({ subject: "📦Your Package Is On The Way📦", status: "complete", sent: 3 }).reason === REASON_FOLLOW_UP)
check("small send reason", classify({ subject: "VIP preview", status: "complete", sent: 6 }).reason === REASON_SMALL)
check("10 people is not small", classify({ subject: "VIP preview", status: "complete", sent: 10 }).isMarketing)
check("9 people is small", !classify({ subject: "VIP preview", status: "complete", sent: 9 }).isMarketing)
check("a large follow-up is still left out", !classify({ subject: "Thank You For Your Purchase", status: "complete", sent: 400 }).isMarketing)
check("before totals arrive, size isn't judged", classify({ subject: "VIP preview", status: "complete", sent: null }).isMarketing)
check("scheduled isn't shown", !isShown({ status: "scheduled", deleted: false }))
check("deleted isn't shown", !isShown({ status: "complete", deleted: true }) && !isShown({ status: "deleted" }))
check("complete is shown", isShown({ status: "complete" }) && isShown({ status: "completed" }))

// ---- overrides
check("override include beats the rules", effectiveMarketing({ is_marketing: false, excluded_reason: REASON_SMALL, include_override: true }).counted)
check("override leave out beats the rules", effectiveMarketing({ is_marketing: true, excluded_reason: null, include_override: false }).reason === REASON_ADMIN)
check("no override: the rules", !effectiveMarketing({ is_marketing: false, excluded_reason: REASON_FOLLOW_UP, include_override: null }).counted)

// ---- rates
check("open rate is opened ÷ delivered", Math.abs(rate(28, 83) - 33.73) < 0.01, rate(28, 83))
check("rate of nothing is 0", rate(5, 0) === 0)

// ---- what gets refreshed
const NOW = Date.parse("2026-12-30T12:00:00Z")
const h = (hoursAgo: number) => new Date(NOW - hoursAgo * 3_600_000).toISOString()
const d = (daysAgo: number) => new Date(NOW - daysAgo * 86_400_000).toISOString()
const dueRows = [
    { id: 1, status: "complete", completed_at: d(1), stats_fetched_at: h(1) }, // fresh numbers: skip
    { id: 2, status: "complete", completed_at: d(2), stats_fetched_at: h(7) }, // stale, recent: due
    { id: 3, status: "complete", completed_at: d(40), stats_fetched_at: h(500) }, // settled: skip
    { id: 4, status: "complete", completed_at: d(40), stats_fetched_at: null }, // never fetched: due, even if old
    { id: 5, status: "scheduled", completed_at: null, stats_fetched_at: null }, // not sent yet: skip
    { id: 6, status: "complete", completed_at: d(3), stats_fetched_at: null, deleted: true }, // deleted: skip
    { id: 7, status: "complete", completed_at: d(0.5), stats_fetched_at: null }, // never fetched, newest: first
    { id: 8, status: "complete", completed_at: d(10), stats_fetched_at: h(30) }, // stale, older numbers than 2: before 2
]
const due = dueForStats(dueRows, NOW).map((r) => r.id)
check("due: never fetched newest first, then oldest numbers", JSON.stringify(due) === JSON.stringify([7, 4, 8, 2]), due)
const many = Array.from({ length: 25 }, (_, i) => ({ id: i, status: "complete", completed_at: d(i % 20), stats_fetched_at: null }))
check("at most 10 a refresh", dueForStats(many, NOW).length === 10)

// ---- the report, Dec 20–29 (store days)
const rows = REAL.map((_, i) => row(i))
const period = { from: "2026-12-20", to: "2026-12-29", days: 10 }
const r = buildEmailStatsReport(rows, period)
check("6 marketing emails counted", r.emails.length === 6, r.emails.length)
check("sent sum", r.sent.value === 506, r.sent.value)
check("opened sum", r.opened.value === 197, r.opened.value)
check("delivered sum", r.delivered === 500, r.delivered)
check("unsubscribed", r.unsubscribed.value === 1)
check("hard bounces", r.hardBounced === 6)
check("open rate", Math.abs(r.openRate - 39.4) < 0.01, r.openRate)
check("4 not counted, with reasons", r.notCounted.length === 4 && r.notCounted.every((x) => x.reason), r.notCounted.map((x) => x.reason))
check("all clicks zero is noticed", r.clicksAllZero)
check("newest first", r.emails[0].sentOn === "2026-12-29", r.emails[0].sentOn)
check("Dec 29 email matches GoHighLevel", r.emails[0].sent === 84 && r.emails[0].delivered === 83 && r.emails[0].opened === 28)
check("trend is per email, oldest first", r.sent.trend.length === 6 && r.sent.trend[0] === 85)
check("hasAny", r.hasAny)

const withInclude = buildEmailStatsReport(rows.map((x) => (x.id === 3 ? { ...x, include_override: true } : x)), period)
check("Include adds it", withInclude.emails.length === 7 && withInclude.sent.value === 510)
const withLeaveOut = buildEmailStatsReport(rows.map((x) => (x.id === 1 ? { ...x, include_override: false } : x)), period)
check("Leave out removes it and lists it", withLeaveOut.emails.length === 5 && withLeaveOut.notCounted.some((x) => x.reason === REASON_ADMIN))

const prevRows = [row(0, { id: 99, completed_at: "2026-12-12T18:00:00Z", sent: 80 })]
const withPrev = buildEmailStatsReport([...rows, ...prevRows], period)
check("previous period compared", withPrev.sent.previous === 80, withPrev.sent.previous)

const waiting = buildEmailStatsReport([...rows, row(0, { id: 50, stats_fetched_at: null, sent: null })], period)
check("emails without numbers wait, not counted", waiting.waiting === 1 && waiting.emails.length === 6)
check("no numbers anywhere: not live", !buildEmailStatsReport([row(0, { stats_fetched_at: null })], period).hasAny)
check("store day: 02:00 UTC is the day before in New York", storeDay("2026-12-30T02:00:00Z") === "2026-12-29")
check("clicks: one real click turns the note off", !buildEmailStatsReport(rows.map((x) => (x.id === 1 ? { ...x, clicked: 2 } : x)), period).clicksAllZero)

// ---- live, read-only
async function live() {
    const env = Object.fromEntries(
        readFileSync(".env.local", "utf8").split("\n").filter((l) => /^[A-Z_]+=/.test(l)).map((l) => {
            const i = l.indexOf("=")
            return [l.slice(0, i), l.slice(i + 1).replace(/^["']|["']$/g, "")]
        }),
    )
    const url = `${env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/email-stats`
    const call = async (key: string | null, body: unknown) => {
        const res = await fetch(url, { method: "POST", headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), "Content-Type": "application/json" }, body: JSON.stringify(body) })
        return { status: res.status, body: await res.json().catch(() => ({})) }
    }
    check("live: no key refused", (await call(null, { action: "list" })).status === 403)
    check("live: public key refused", (await call(env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { action: "list" })).status === 403)
    const list = await call(env.SUPABASE_SERVICE_ROLE_KEY, { action: "list" })
    check("live: list works", list.status === 200 && !list.body.error, list.body.error)
    const emails = (list.body.emails ?? []) as any[]
    check("live: every email listed once", emails.length === list.body.total && new Set(emails.map((e) => e.id)).size === emails.length, [emails.length, list.body.total])
    check("live: no contact details in the list", !JSON.stringify(list.body).match(/[\w.+-]+@[\w-]+\.\w+/))
    const newest = emails.filter((e) => isShown(e)).sort((a, b) => b.completedAt.localeCompare(a.completedAt)).slice(0, 10)
    const stats = await call(env.SUPABASE_SERVICE_ROLE_KEY, { action: "stats", items: newest.map((e) => ({ source: e.source, id: e.id })) })
    const results = (stats.body.results ?? []) as any[]
    check("live: totals for all 10", results.length === 10 && results.every((x) => x.stats), results.filter((x) => !x.stats))
    check("live: real numbers, not zeros", results.some((x) => x.stats && x.stats.sent > 0))
    const tooMany = await call(env.SUPABASE_SERVICE_ROLE_KEY, { action: "stats", items: Array.from({ length: 11 }, () => ({ source: "bulk-actions", id: "x" })) })
    check("live: more than 10 refused", tooMany.status === 400)
    const asRows: EmailStatsRow[] = newest.map((e, i) => {
        const s = results.find((x) => x.id === e.id)?.stats ?? {}
        const rules = classify({ subject: e.subject, status: e.status, sent: s.sent ?? null })
        return { ...row(0), id: i + 1, subject: e.subject, completed_at: e.completedAt, sent: s.sent, delivered: s.delivered, opened: s.opened, clicked: s.clicked, unsubscribed: s.unsubscribed, is_marketing: rules.isMarketing, excluded_reason: rules.reason }
    })
    const lr = buildEmailStatsReport(asRows, { from: "2026-01-01", to: "2026-12-31", days: 365 })
    console.log(`live: of the 10 newest, ${lr.emails.length} counted (${lr.sent.value} sent, ${lr.opened.value} opened, ${lr.clicked.value} clicked), ${lr.notCounted.length} left out: ${lr.notCounted.map((x) => `${x.subject} (${x.reason})`).join("; ")}`)
}

async function main() {
    if (process.argv.includes("--live")) await live()
    console.log(`${passed} passed, ${failed} failed`)
    process.exit(failed ? 1 : 0)
}
main()
