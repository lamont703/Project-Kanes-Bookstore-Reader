/**
 * The site search log (KD item 9; docs/site-search-report-plan.md).
 *
 * Browse posts here once a search has settled (components/analytics/
 * record-search.tsx). Every search counts, whether or not the visitor accepted
 * tracking (Lamont, 2026-12-30), so what is kept is deliberately thin:
 *   - the term (cleaned, lower-cased, at most 100 characters), the genre filter,
 *     and the counts worked out HERE, never taken from the browser;
 *   - whether Analytics was on (consented);
 *   - the account, only when signed in with Marketing on;
 *   - the time, rounded to the hour by the database.
 * Never a visitor or session id, IP address, device, location, referrer or
 * user agent. Searches that look like an email address, phone or card number
 * are not saved; only a daily count of them is.
 *
 * Nothing is saved when: the switch is off, the request isn't from this site,
 * it's a bot, the searcher is staff (admin or employee), or it came from an
 * admin or preview page. It always answers 204.
 */

import { NextRequest } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { CONSENT_COOKIE, CONSENT_VERSION } from "@/lib/consent"
import { BOT_RE, SEARCH_LOG_ENABLED, isUntrackedPath } from "@/lib/analytics/config"
import { bookSearchFilter, cleanQuery, containsPattern, looksPersonal, normalizeTerm } from "@/lib/search/catalog-search"
import { getActiveGenres } from "@/lib/genres"
import { isStaffRole } from "@/lib/roles"

const MAX_BODY_BYTES = 2_000
const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } })

let warned = false

function consentFrom(request: NextRequest): { analytics: boolean; marketing: boolean } {
    try {
        const raw = request.cookies.get(CONSENT_COOKIE)?.value
        if (!raw) return { analytics: false, marketing: false }
        const parsed = JSON.parse(decodeURIComponent(raw))
        if (parsed?.v !== CONSENT_VERSION) return { analytics: false, marketing: false }
        return { analytics: parsed.analytics === true, marketing: parsed.marketing === true }
    } catch {
        return { analytics: false, marketing: false }
    }
}

/** Only from a page of this site, and never from an admin or preview page. */
function fromThisSite(request: NextRequest): boolean {
    const host = request.headers.get("host")
    const origin = request.headers.get("origin")
    if (!host || !origin) return false
    try {
        if (new URL(origin).host !== host) return false
        const referer = request.headers.get("referer")
        if (referer && isUntrackedPath(new URL(referer).pathname)) return false
        return true
    } catch {
        return false
    }
}

export async function POST(request: NextRequest) {
    if (!SEARCH_LOG_ENABLED) return done()
    try {
        if (!fromThisSite(request)) return done()
        const ua = request.headers.get("user-agent") ?? ""
        if (!ua || BOT_RE.test(ua)) return done()

        const text = await request.text()
        if (text.length > MAX_BODY_BYTES) return done()
        const body = JSON.parse(text) as Record<string, unknown>
        const query = cleanQuery(typeof body.term === "string" ? body.term : "")
        const term = normalizeTerm(query)
        if (term.length < 2) return done()

        // Staff checking the shop aren't customers. The sign-in is read for
        // everyone, but kept only with Marketing on (below).
        const { data: auth } = await (await createClient()).auth.getUser()
        const admin = createAdminClient()
        if (auth.user) {
            const { data: me } = await admin.from("users").select("role").eq("id", auth.user.id).maybeSingle()
            if (isStaffRole(me?.role)) return done()
        }

        if (looksPersonal(term)) {
            await admin.rpc("search_log_hide")
            return done()
        }

        const genres = await getActiveGenres()
        const genre = typeof body.genre === "string" && genres.includes(body.genre) ? body.genre : null

        // The same rules as the Browse page, so "results" is what the visitor saw.
        const books = () =>
            admin
                .from("books")
                .select("id", { count: "exact", head: true })
                .eq("status", "published")
                .is("deleted_at", null)
                .eq("product_type", "book")
                .or(bookSearchFilter(query))
        const [shown, merch] = await Promise.all([
            genre ? books().eq("genre", genre) : books(),
            admin
                .from("books")
                .select("id", { count: "exact", head: true })
                .eq("status", "published")
                .is("deleted_at", null)
                .eq("product_type", "merch")
                .ilike("title", containsPattern(query)),
        ])
        if (shown.error || merch.error) return done()
        const results = shown.count ?? 0
        const merchMatches = merch.count ?? 0
        let carried = results > 0 || merchMatches > 0
        if (!carried && genre) {
            const any = await books()
            carried = !any.error && (any.count ?? 0) > 0
        }

        const consent = consentFrom(request)
        const { error } = await admin.from("search_log").insert({
            term,
            genre,
            results,
            merch_matches: merchMatches,
            carried,
            consented: consent.analytics,
            user_id: consent.marketing ? (auth.user?.id ?? null) : null,
        })
        if (error && !warned) {
            // Logged once per server instance, never with the term.
            warned = true
            console.warn("[search-log] write failed:", error.code ?? "", error.message)
        }
    } catch {
        // Malformed request or a database hiccup: drop it.
    }
    return done()
}
