/**
 * Which GoHighLevel emails count as marketing, and which need fresh totals
 * (KD item 10, docs/email-numbers-plan.md, section 2). Plain functions, no
 * server imports, so scripts/test-email-stats.ts can run them directly.
 *
 * Rules, first match decides:
 *   1. an admin's Include / Leave out choice, always
 *   2. not completed, or deleted: not shown at all (see isShown)
 *   3. a known order follow-up subject: left out, at any size
 *   4. sent to fewer than 10 people: left out (follow-ups and tests)
 *   5. everything else: marketing
 */

/** Order follow-ups GoHighLevel sends as bulk emails. Compared with normalizeSubject. */
export const FOLLOW_UP_SUBJECTS = [
    "Your Package Is On The Way",
    "Thank You For Your Purchase",
    "How Did You Like it?",
    "We're Working On Your Orders",
]

/** Sends to fewer people than this are left out (Lamont, 2026-12-30). */
export const SMALL_SEND = 10

/** Numbers are refreshed for this long after an email completes, then count as settled. */
export const SETTLE_DAYS = 30
/** Numbers younger than this aren't fetched again. */
export const STALE_HOURS = 6
/** At most this many totals are fetched per refresh. */
export const MAX_FETCH = 10

export const REASON_FOLLOW_UP = "Order follow-up"
export const REASON_SMALL = "Small send (likely a follow-up or test)"
export const REASON_ADMIN = "Left out by an admin"

/** Lower case, letters, digits and spaces only: emoji and punctuation dropped. */
export function normalizeSubject(s: string | null | undefined): string {
    return (s ?? "")
        .normalize("NFKD")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim()
}

const FOLLOW_UPS = new Set(FOLLOW_UP_SUBJECTS.map(normalizeSubject))

export function isFollowUpSubject(subject: string | null | undefined): boolean {
    return FOLLOW_UPS.has(normalizeSubject(subject))
}

export interface RuleInput {
    subject: string | null
    status: string | null
    deleted?: boolean | null
    /** null before the totals have been fetched. */
    sent: number | null
}

export function isCompleted(status: string | null | undefined): boolean {
    return /^complete/i.test(status ?? "")
}

/** Rule 2: only completed, undeleted emails are shown at all. */
export function isShown(e: Pick<RuleInput, "status" | "deleted">): boolean {
    return isCompleted(e.status) && !e.deleted
}

/** Rules 3 to 5, which are stored with the row: the admin's choice is applied on top by effectiveMarketing. */
export function classify(e: RuleInput): { isMarketing: boolean; reason: string | null } {
    if (isFollowUpSubject(e.subject)) return { isMarketing: false, reason: REASON_FOLLOW_UP }
    if (e.sent !== null && e.sent < SMALL_SEND) return { isMarketing: false, reason: REASON_SMALL }
    return { isMarketing: true, reason: null }
}

/** Rule 1 on top of the stored rules: an admin's choice always wins. */
export function effectiveMarketing(r: { is_marketing: boolean; excluded_reason: string | null; include_override: boolean | null }): { counted: boolean; reason: string | null } {
    if (r.include_override === true) return { counted: true, reason: null }
    if (r.include_override === false) return { counted: false, reason: REASON_ADMIN }
    return { counted: r.is_marketing, reason: r.is_marketing ? null : (r.excluded_reason ?? REASON_SMALL) }
}

export interface DueInput {
    id: number
    status: string | null
    deleted?: boolean | null
    completed_at: string | null
    stats_fetched_at: string | null
}

/**
 * The emails whose totals should be fetched now, at most MAX_FETCH: never
 * fetched first (newest first), then those completed in the last SETTLE_DAYS
 * whose numbers are older than STALE_HOURS (oldest numbers first).
 */
export function dueForStats<T extends DueInput>(rows: T[], now = Date.now(), max = MAX_FETCH): T[] {
    const settled = now - SETTLE_DAYS * 86_400_000
    const stale = now - STALE_HOURS * 3_600_000
    const shown = rows.filter((r) => isShown(r) && r.completed_at)
    const never = shown
        .filter((r) => !r.stats_fetched_at)
        .sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? ""))
    const refresh = shown
        .filter((r) => r.stats_fetched_at && Date.parse(r.completed_at!) >= settled && Date.parse(r.stats_fetched_at) < stale)
        .sort((a, b) => a.stats_fetched_at!.localeCompare(b.stats_fetched_at!))
    return [...never, ...refresh].slice(0, max)
}

/** A rate as a percentage, 0 when there's nothing to divide by. */
export function rate(part: number, whole: number): number {
    return whole > 0 ? (part / whole) * 100 : 0
}
