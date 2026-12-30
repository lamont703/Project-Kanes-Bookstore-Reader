/**
 * Checks for the site search log's rules (docs/site-search-report-plan.md).
 *
 *   npx tsx scripts/test-site-search.ts          rules only, no network
 *   npx tsx scripts/test-site-search.ts --live   also runs read-only catalog
 *                                                 searches with the public key
 *
 * Writes nothing anywhere. Prints no keys.
 */

import { readFileSync } from "node:fs"
import { bookSearchFilter, cleanQuery, containsPattern, looksPersonal, normalizeTerm, statusOf } from "../lib/search/catalog-search"

let failed = 0
function check(name: string, ok: boolean) {
    console.log(`${ok ? "pass" : "FAIL"}  ${name}`)
    if (!ok) failed++
}

// Cleaning
check("spaces collapsed and trimmed", cleanQuery("  t   shirt  ") === "t shirt")
check("capped at 100", cleanQuery("x".repeat(300)).length === 100)
check("normalized term is lower-case", normalizeTerm("  Kane ") === "kane")
check("missing query is empty", cleanQuery(undefined) === "")

// Personal details are never saved
for (const t of ["name@example.com", "555 123 4567", "(555) 123-4567", "+1 555.123.4567", "4111 1111 1111 1111", "5551234"]) {
    check(`personal: ${t}`, looksPersonal(normalizeTerm(t)))
}
for (const t of ["kane", "book 2", "harry potter 7", "1984", "top 100 books", "2026 calendar"]) {
    check(`not personal: ${t}`, !looksPersonal(normalizeTerm(t)))
}

// Escaping
check("% and _ are literal", containsPattern("50%_off") === "%50\\%\\_off%")
check("backslash is literal", containsPattern("a\\b") === "%a\\\\b%")
check("* becomes a single-character match", containsPattern("k*ne") === "%k_ne%")
check("value is quoted inside or=()", bookSearchFilter("a,b)") === 'title.ilike."%a,b)%",author.ilike."%a,b)%"')
check("double quote escaped", bookSearchFilter('say "hi"').includes('"%say \\"hi\\"%"'))

// Statuses
check("books shown: Found", statusOf({ results: 3, merch_matches: 0, carried: true, genre: null }) === "Found")
check("merch only", statusOf({ results: 0, merch_matches: 2, carried: true, genre: null }) === "Merch only")
check("other genre", statusOf({ results: 0, merch_matches: 0, carried: true, genre: "Children" }) === "Other genre")
check("not carried", statusOf({ results: 0, merch_matches: 0, carried: false, genre: null }) === "Not carried")
check("not carried within a genre", statusOf({ results: 0, merch_matches: 0, carried: false, genre: "Children" }) === "Not carried")

async function live() {
    const { createClient } = await import("@supabase/supabase-js")
    const env: Record<string, string> = {}
    for (const f of [".env", ".env.local"]) {
        try {
            for (const line of readFileSync(f, "utf8").split("\n")) {
                const m = line.match(/^(NEXT_PUBLIC_SUPABASE_URL|NEXT_PUBLIC_SUPABASE_ANON_KEY)=(.*)$/)
                if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "")
            }
        } catch {}
    }
    const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } })
    const books = (q: string) =>
        sb.from("books").select("id", { count: "exact", head: true }).eq("status", "published").is("deleted_at", null).eq("product_type", "book").or(bookSearchFilter(cleanQuery(q)))
    const merch = (q: string) =>
        sb.from("books").select("id", { count: "exact", head: true }).eq("status", "published").is("deleted_at", null).eq("product_type", "merch").ilike("title", containsPattern(cleanQuery(q)))
    const kane = await books("kane")
    check("live: 'kane' finds books", !kane.error && (kane.count ?? 0) > 0)
    const upper = await books("  KANE ")
    check("live: case and spaces don't matter", upper.count === kane.count)
    for (const q of ["a,b)", "(", "50%", 'say "hi"', "back\\slash", "or=(x)", "the,"]) {
        const r = await books(q)
        check(`live: ${JSON.stringify(q)} doesn't break the search`, !r.error)
    }
    const wild = await books("k_ne")
    check("live: _ is not a wildcard", !wild.error && wild.count === 0)
    const tee = await merch("tee")
    check("live: merch is searchable", !tee.error && (tee.count ?? 0) > 0)
}

;(async () => {
    if (process.argv.includes("--live")) await live()
    console.log(failed ? `\n${failed} FAILED` : "\nAll passed")
    process.exit(failed ? 1 : 0)
})()
