/**
 * First-party customer tracking: the switch and the vocabulary, shared by the
 * browser tracker (./track.ts), the collector (app/api/t) and Insights.
 *
 * The whole feature is OFF until NEXT_PUBLIC_FIRST_PARTY_TRACKING is "on" in
 * the environment. Switch it on only after:
 *   1. supabase/migrations/20261231000000_first_party_analytics.sql has run, and
 *   2. the privacy wording in docs/tracking-privacy-wording.md is approved and
 *      published on the privacy policy page.
 * While it is off nothing is recorded, the consent banner keeps its current
 * wording and Global Privacy Control behaviour, and Insights shows sample data.
 */

export const TRACKING_ENABLED = process.env.NEXT_PUBLIC_FIRST_PARTY_TRACKING === "on"

/**
 * The site search log (docs/site-search-report-plan.md): every search on
 * Browse is counted, with nothing that identifies the visitor unless they are
 * signed in with Marketing on. OFF until NEXT_PUBLIC_SEARCH_LOG is "on", which
 * waits for the Privacy Policy wording in that plan to be published. It needs
 * tracking on too, because its wording builds on the tracking wording.
 *
 * While it is off: nothing is written to search_log, the cookie banner keeps
 * its current words, nobody is asked for consent again, and searches are
 * recorded as before (a "search" event, with Analytics consent only).
 * Turning it on asks everyone for their choices again (lib/consent.ts).
 *
 * NEXT_PUBLIC_ because the cookie banner, which runs in the browser, must
 * switch wording with it. Changing it needs a redeploy.
 */
export const SEARCH_LOG_ENABLED = TRACKING_ENABLED && process.env.NEXT_PUBLIC_SEARCH_LOG === "on"

/** Requests that are crawlers, link previews or scripts, not people. */
export const BOT_RE = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|headless|lighthouse|monitor|curl|wget|python-requests/i

export const EVENT_NAMES = ["session_start", "page_view", "item_view", "list_view", "filter", "search", "add_to_cart"] as const
export type EventName = (typeof EVENT_NAMES)[number]

export const PAGE_TYPES = [
    "home", "browse", "book", "product", "morefunk", "cart", "checkout",
    "book-club", "read", "game", "account", "info", "other",
] as const
export type PageType = (typeof PAGE_TYPES)[number]

/** The only props an event may carry, each a short string or a number. */
export const PROP_KEYS = ["genre", "sort", "term", "results", "category", "format", "quantity"] as const
export type PropKey = (typeof PROP_KEYS)[number]
export type EventProps = Partial<Record<PropKey, string | number>>

/** Random id for this browser. Created only after analytics consent; removed when it is withdrawn. */
export const VISITOR_COOKIE = "kk_vid"
/** Current visit: "<uuid>.<last activity ms>". Ends after 30 minutes without activity. */
export const SESSION_COOKIE = "kk_sid"
export const SESSION_IDLE_MS = 30 * 60 * 1000
/** Matches the consent cookie, so the visitor id never outlives the choice that allowed it. */
export const VISITOR_MAX_AGE_SECONDS = 60 * 60 * 24 * 180

export const MAX_EVENTS_PER_BATCH = 50

/**
 * Staff at work, not customers browsing: never recorded. That is the admin
 * panel and /preview, where admins look at page drafts before publishing.
 */
const UNTRACKED_PREFIXES = ["/admin", "/preview"]

export function isUntrackedPath(path: string): boolean {
    return UNTRACKED_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** What kind of page a path is. Decided on the server too, so the browser's word is never taken for it. */
export function pageTypeOf(path: string): PageType {
    if (path === "/") return "home"
    const top = path.split("/")[1] ?? ""
    switch (top) {
        case "browse": return "browse"
        case "book": return "book"
        case "product": return "product"
        case "morefunk": return "morefunk"
        case "cart": return "cart"
        case "checkout": return "checkout"
        case "book-club": return "book-club"
        case "read": return "read"
        case "games": return "game"
        case "dashboard":
        case "login":
        case "auth":
        case "forgot-password":
        case "reset-password":
            return "account"
        case "about":
        case "contact":
        case "privacy-policy":
        case "terms":
        case "characters":
            return "info"
        default:
            return "other"
    }
}
