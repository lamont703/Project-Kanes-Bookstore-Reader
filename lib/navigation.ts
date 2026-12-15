import { canonicalUrl, appUrl } from "@/lib/hosts"

/**
 * The single source of truth for site navigation across both hosts.
 *
 * There is one host now. The two modes that remain, "marketing" and "app", no
 * longer mean two origins — they mean two sets of chrome on the same site: the
 * marketing pages keep a header that leads with "Join The Club", the rest of
 * the app keeps one that leads with the account. Both read the real session.
 *
 * Every destination is therefore same-origin and relative. The marketing/app
 * split in each NavItem survives because it still records which chrome owns a
 * page, and because it is what a reader of this file needs to understand the
 * header they are looking at.
 */

export type NavMode = "marketing" | "app"

export interface NavItem {
    label: string
    /** Path when rendered on the marketing host. Omit if the app host owns it. */
    marketing?: string
    /** Path when rendered on the app host. Omit if the marketing host owns it. */
    app?: string
    /** Only show when the viewer is signed in (app host only). */
    requiresAuth?: boolean
    /** Only show for premium members or admins. */
    requiresPremium?: boolean
    /** Only show for admins. */
    requiresAdmin?: boolean
    /** Only show for staff — admins and employees. */
    requiresStaff?: boolean
}

/** Primary navigation, shown on both hosts in this order. */
export const PRIMARY_NAV: NavItem[] = [
    // Books goes to the app's real catalogue at /browse from every host, rather
    // The marketing duplicates at /kometbooks and /komet-book-club have been
    // retired: they showed imported GoHighLevel copy of pages the app already
    // owns, so there were two versions of the same thing and only one was real.
    { label: "Books", app: "/browse" },
    // Book Club goes to the app's membership page — join flow, bundles, member
    // benefits — not the app root, which now serves the marketing homepage on
    // every host and would have made this a no-op link.
    { label: "Book Club", app: "/book-club" },
    { label: "Characters", marketing: "/characters", app: "/characters" },
    { label: "More Funk", marketing: "/morefunk", app: "/morefunk" },
    // Public, like Characters: the arcade is a reason to visit, not a member perk.
    { label: "Games", marketing: "/games", app: "/games" },
]

/** Account menu. Every entry is owned by the app host. */
export const ACCOUNT_NAV: NavItem[] = [
    { label: "My Library", app: "/dashboard", requiresAuth: true },
    { label: "Discussions", app: "/book-club/discussions", requiresPremium: true },
    { label: "Events", app: "/book-club/events", requiresPremium: true },
    // Staff, not admin: employees get the catalogue sections of the panel, so
    // hiding the way in would leave them with no route to their own work.
    { label: "Admin", app: "/admin", requiresStaff: true },
]

/** Footer links, by column. */
export const FOOTER_NAV = {
    explore: [
        { label: "Home", marketing: "/", app: "/" },
        { label: "About", marketing: "/about", app: "/about" },
        { label: "Characters", marketing: "/characters", app: "/characters" },
        { label: "Games", marketing: "/games", app: "/games" },
        { label: "Contact", marketing: "/contact", app: "/contact" },
        { label: "Privacy Policy", marketing: "/privacy-policy", app: "/privacy-policy" },
    ] as NavItem[],
    shop: [
        { label: "Komet Books", app: "/browse" },
        { label: "More Funk", marketing: "/morefunk", app: "/morefunk" },
        { label: "Komet Book Club", app: "/book-club" },
        { label: "Komet Book Library", app: "/dashboard" },
    ] as NavItem[],
}

export interface ResolvedLink {
    label: string
    href: string
    /** True when the link crosses to the other host and needs a plain anchor. */
    external: boolean
}

/**
 * Resolve an item for the host currently rendering it.
 *
 * Same-host destinations stay relative so client navigation works. Anything
 * owned by the other host becomes an absolute URL — a relative link would keep
 * the visitor on a host where the route does not belong.
 */
export function resolveNavItem(item: NavItem, mode: NavMode): ResolvedLink {
    const own = mode === "marketing" ? item.marketing : item.app
    if (own) return { label: item.label, href: own, external: false }

    const other = mode === "marketing" ? item.app : item.marketing
    const href = mode === "marketing" ? appUrl(other ?? "/") : canonicalUrl(other ?? "/")

    // "external" means a genuinely different origin. Since the consolidation
    // nothing is: appUrl and every nav path are relative, so this is always
    // false and every link renders as <Link>. Kept because getting it wrong is
    // what once forced a full document reload on every click.
    return { label: item.label, href, external: /^https?:\/\//.test(href) }
}

export interface Viewer {
    isLoggedIn: boolean
    isPremium: boolean
    isAdmin: boolean
    /** Admin or employee. Defaults to isAdmin for callers that predate the employee role. */
    isStaff?: boolean
}

/**
 * Which account entries to show.
 *
 * Gated purely on the viewer, with no per-host special case. A signed-out
 * visitor sees none of My Library, Discussions, Events or Admin; a signed-in
 * one sees what their role allows.
 *
 * This works on the apex too, because there is no session there — the viewer
 * always resolves to signed out, so the same rule hides the same entries. The
 * previous version special-cased marketing mode and let My Library through to
 * signed-out visitors, which is what surfaced a members-only link on the public
 * site.
 */
export function visibleAccountNav(_mode: NavMode, viewer: Viewer): NavItem[] {
    return ACCOUNT_NAV.filter((item) => {
        if (item.requiresStaff) return viewer.isStaff ?? viewer.isAdmin
        if (item.requiresAdmin) return viewer.isAdmin
        if (item.requiresPremium) return viewer.isPremium || viewer.isAdmin
        if (item.requiresAuth) return viewer.isLoggedIn
        return true
    })
}
