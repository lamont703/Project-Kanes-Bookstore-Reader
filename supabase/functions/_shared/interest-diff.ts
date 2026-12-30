// supabase/functions/_shared/interest-diff.ts
//
// Works out, for each person, which GoHighLevel interest tags to add and which
// to remove (docs/interest-groups-plan.md, section 3). Pure: no Deno or Node
// APIs and no imports, so the interest-sync Edge Function and the site's
// Preview (lib/interest-groups/server.ts) use exactly the same rules.
//
// The rules:
//   - Only tags starting with "interest-" are ever added, removed or recorded.
//   - A tag the site put on that is missing from GoHighLevel was removed by
//     hand: it is blocked and never added again (until an admin lifts the block).
//   - A blocked tag is never added.
//   - A tag the site put on that the person no longer qualifies for is removed.
//   - A tag the person qualifies for that GoHighLevel already has is recorded
//     as the site's, so the site manages it from then on.
//
// Without GoHighLevel's tags (the Preview), removals by hand can't be seen, so
// the plan assumes GoHighLevel matches what the site recorded.

export const INTEREST_TAG_PREFIX = 'interest-'

export type InterestReason = 'purchase' | 'browsing'

export interface DesiredTag {
    user_id: string
    tag: string
    reason: InterestReason
    qualified_at: string
}

export interface StoredTag {
    user_id: string
    tag: string
    reason: InterestReason
    qualified_at: string
}

export interface BlockedTag {
    user_id: string
    tag: string
}

export interface UserTagPlan {
    userId: string
    /** Tags to add in GoHighLevel. */
    add: string[]
    /** Tags to remove in GoHighLevel. */
    remove: string[]
    /** Tags someone removed by hand: block them. */
    block: string[]
    /** Rows to write to interest_tags (added, or already there and still wanted). */
    record: DesiredTag[]
    /** Tags whose interest_tags row should be deleted. */
    forget: string[]
}

const isInterestTag = (tag: string) => tag.startsWith(INTEREST_TAG_PREFIX)

function groupBy<T extends { user_id: string }>(rows: T[]): Map<string, T[]> {
    const out = new Map<string, T[]>()
    for (const row of rows) {
        const list = out.get(row.user_id)
        if (list) list.push(row)
        else out.set(row.user_id, [row])
    }
    return out
}

/**
 * @param ghlTags  Each person's current GoHighLevel tags, when known. A person
 *                 missing from the map (or the whole map left out) is planned
 *                 from the site's own record alone.
 */
export function planInterestTags(input: {
    desired: DesiredTag[]
    stored: StoredTag[]
    blocks: BlockedTag[]
    ghlTags?: Map<string, string[]>
}): UserTagPlan[] {
    const desired = groupBy(input.desired.filter((d) => isInterestTag(d.tag)))
    const stored = groupBy(input.stored.filter((s) => isInterestTag(s.tag)))
    const blocks = groupBy(input.blocks)
    const people = new Set([...desired.keys(), ...stored.keys()])

    const plans: UserTagPlan[] = []
    for (const userId of [...people].sort()) {
        const want = new Map((desired.get(userId) ?? []).map((d) => [d.tag, d]))
        const had = new Map((stored.get(userId) ?? []).map((s) => [s.tag, s]))
        const blocked = new Set((blocks.get(userId) ?? []).map((b) => b.tag))
        const known = input.ghlTags?.get(userId)
        const inGhl = known ? new Set(known.map((t) => t.toLowerCase())) : null

        const plan: UserTagPlan = { userId, add: [], remove: [], block: [], record: [], forget: [] }

        for (const tag of had.keys()) {
            const stillWanted = want.has(tag) && !blocked.has(tag)
            if (inGhl && !inGhl.has(tag)) {
                // The site put it on and it's gone: someone removed it by hand.
                if (stillWanted) plan.block.push(tag)
                plan.forget.push(tag)
            } else if (!stillWanted) {
                plan.remove.push(tag)
                plan.forget.push(tag)
            } else {
                plan.record.push(want.get(tag)!)
            }
        }

        for (const [tag, row] of want) {
            if (had.has(tag) || blocked.has(tag)) continue
            if (!(inGhl && inGhl.has(tag))) plan.add.push(tag)
            plan.record.push(row)
        }

        plan.add.sort()
        plan.remove.sort()
        plan.block.sort()
        plan.forget.sort()
        plan.record.sort((a, b) => a.tag.localeCompare(b.tag))
        plans.push(plan)
    }
    return plans
}

/** True when the plan changes anything in GoHighLevel or the site's records. */
export function planChangesSomething(plan: UserTagPlan, stored: StoredTag[]): boolean {
    if (plan.add.length || plan.remove.length || plan.block.length || plan.forget.length) return true
    const before = new Map(stored.filter((s) => s.user_id === plan.userId).map((s) => [s.tag, s]))
    return plan.record.some((r) => {
        const s = before.get(r.tag)
        return !s || s.reason !== r.reason || s.qualified_at !== r.qualified_at
    })
}
