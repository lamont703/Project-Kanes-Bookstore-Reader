/**
 * Checks the interest-group rules without touching GoHighLevel or the database.
 *
 *   npx tsx scripts/test-interest-groups.ts
 *
 * 1. planInterestTags (supabase/functions/_shared/interest-diff.ts): adding,
 *    removing, blocking tags removed by hand, never touching other tags.
 * 2. The crews: every character has one, and the slugs match the database's
 *    check list in migration 20261231000001.
 *
 * The genre combining is checked against the live database function separately
 * (see docs/interest-groups-plan.md, "How it was checked").
 */

import { readFileSync } from "node:fs"
import { planInterestTags, planChangesSomething, type DesiredTag, type StoredTag } from "../supabase/functions/_shared/interest-diff"
import { BOOK_CHARACTERS } from "../lib/characters"
import { CREWS, crewOfCharacter, genreTag } from "../lib/interest-groups/groups"

let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
    if (ok) console.log(`  ok   ${name}`)
    else {
        failed++
        console.log(`  FAIL ${name}`, detail ?? "")
    }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

const T = "2026-01-01T00:00:00Z"
const d = (user: string, tag: string, reason: "purchase" | "browsing" = "purchase"): DesiredTag => ({ user_id: user, tag, reason, qualified_at: T })
const s = (user: string, tag: string, reason: "purchase" | "browsing" = "purchase"): StoredTag => ({ user_id: user, tag, reason, qualified_at: T })

console.log("planInterestTags")
{
    const [p] = planInterestTags({ desired: [d("a", "interest-genre-sports")], stored: [], blocks: [] })
    check("new member gets the tag", eq(p.add, ["interest-genre-sports"]) && eq(p.remove, []) && p.record.length === 1)
}
{
    const [p] = planInterestTags({ desired: [], stored: [s("a", "interest-genre-sports", "browsing")], blocks: [] })
    check("no longer qualifies: tag removed and forgotten", eq(p.remove, ["interest-genre-sports"]) && eq(p.forget, ["interest-genre-sports"]) && eq(p.add, []))
}
{
    const [p] = planInterestTags({ desired: [d("a", "interest-genre-sports")], stored: [s("a", "interest-genre-sports")], blocks: [] })
    check("still qualifies: nothing to do", !planChangesSomething(p, [s("a", "interest-genre-sports")]))
}
{
    const [p] = planInterestTags({
        desired: [d("a", "interest-genre-sports")],
        stored: [s("a", "interest-genre-sports")],
        blocks: [],
        ghlTags: new Map([["a", ["app-user", "order-confirmed"]]]),
    })
    check("removed by hand in GoHighLevel: blocked, not re-added", eq(p.block, ["interest-genre-sports"]) && eq(p.add, []) && eq(p.forget, ["interest-genre-sports"]) && eq(p.record, []))
}
{
    const [p] = planInterestTags({ desired: [d("a", "interest-genre-sports")], stored: [], blocks: [{ user_id: "a", tag: "interest-genre-sports" }] })
    check("blocked tag is never added", eq(p.add, []) && eq(p.record, []))
}
{
    const [p] = planInterestTags({ desired: [d("a", "interest-genre-sports")], stored: [s("a", "interest-genre-sports")], blocks: [{ user_id: "a", tag: "interest-genre-sports" }] })
    check("block added while tagged: tag removed", eq(p.remove, ["interest-genre-sports"]))
}
{
    const [p] = planInterestTags({ desired: [d("a", "interest-genre-crime")], stored: [], blocks: [], ghlTags: new Map([["a", ["Interest-Genre-Crime"]]]) })
    check("already in GoHighLevel (any case): recorded, not re-added", eq(p.add, []) && p.record.length === 1)
}
{
    const plans = planInterestTags({ desired: [d("a", "app-user"), d("a", "vip")], stored: [s("a", "active-subscriber")], blocks: [] })
    check("tags without the interest- prefix are never touched", plans.length === 0)
}
{
    const [p] = planInterestTags({
        desired: [d("a", "interest-genre-sports", "purchase")],
        stored: [s("a", "interest-genre-sports", "browsing")],
        blocks: [],
    })
    check("browsing member who then buys: record updated, no GoHighLevel change", eq(p.add, []) && eq(p.remove, []) && planChangesSomething(p, [s("a", "interest-genre-sports", "browsing")]))
}
{
    const [p] = planInterestTags({
        desired: [d("a", "interest-genre-sports")],
        stored: [s("a", "interest-genre-crime"), s("a", "interest-crew-kane")],
        blocks: [],
        ghlTags: new Map([["a", ["interest-genre-crime", "app-user"]]]),
    })
    check(
        "mixed: one added, one removed, one already gone by hand (not wanted, so not blocked)",
        eq(p.add, ["interest-genre-sports"]) && eq(p.remove, ["interest-genre-crime"]) && eq(p.block, []) && eq(p.forget, ["interest-crew-kane", "interest-genre-crime"]),
        p,
    )
}
{
    // Marketing turned off: the database function drops browsing-based rows, so
    // the person simply no longer appears in `desired` for those tags.
    const before = [s("a", "interest-genre-sports", "purchase"), s("a", "interest-genre-crime", "browsing")]
    const [p] = planInterestTags({ desired: [d("a", "interest-genre-sports", "purchase")], stored: before, blocks: [] })
    check("Marketing off: browsing group removed, purchase group kept", eq(p.remove, ["interest-genre-crime"]) && eq(p.add, []))
}

console.log("crews")
check("every character has a crew", BOOK_CHARACTERS.every((c) => crewOfCharacter(c.slug) !== null))
check("8 crews", CREWS.length === 8)
const migration = readFileSync("supabase/migrations/20261231000001_interest_groups.sql", "utf8")
const listed = [...(migration.match(/crew_slug in \(([\s\S]*?)\)\)/)?.[1] ?? "").matchAll(/'([^']+)'/g)].map((m) => m[1]).sort()
check("crew slugs match the database's list", eq(listed, CREWS.map((c) => c.slug).sort()), listed)

console.log("genre tags")
check("combined pairs share a tag", genreTag("Crime, Mystery, Thriller, Street Literature") === genreTag("Crime") && genreTag("Self Help, Business & Money") === "interest-genre-self-help")
check("curly apostrophe", genreTag("Kane’s Book Selection") === "interest-genre-kane-s-book-selection")

console.log(failed ? `\n${failed} FAILED` : "\nall passed")
process.exit(failed ? 1 : 0)
