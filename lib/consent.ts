/**
 * Visitor consent for nonessential cookies and tracking.
 *
 * KD's direction: opt-in. Nothing nonessential runs until the visitor says yes.
 *
 * Global Privacy Control (navigator.globalPrivacyControl): until first-party
 * tracking is switched on, it forces marketing off whatever the stored choice
 * says. Once tracking is on (lib/analytics/config.ts), it only means marketing
 * starts off: a visitor who clicks Accept all, or turns marketing on, is taken
 * at their word (decided 2026-12-29). Do Not Track is not read either way.
 *
 * Categories:
 *   - necessary  Sign-in, cart, checkout, security, remembering this choice.
 *                Always on; not stored.
 *   - analytics  Measuring how the site is used (Vercel Analytics today; the
 *                first-party tracker in docs/first-party-analytics-plan.md later).
 *   - marketing  Interest-based marketing: segments, targeted email, ad pixels.
 *                With first-party tracking on, also what links a signed-in
 *                customer's browsing to their account.
 *
 * The choice lives in a first-party cookie (not localStorage) so server code
 * can read it too when the tracker's API route arrives. It is host-only: the
 * book club host and the apex each ask once.
 *
 * Browser-only helpers: they return "no consent" during server rendering.
 */

import { SEARCH_LOG_ENABLED, TRACKING_ENABLED } from "@/lib/analytics/config"

export type ConsentCategory = "analytics" | "marketing"

export interface ConsentChoice {
    /** Bump CONSENT_VERSION when categories or their meaning change; older choices are then asked again. */
    v: number
    analytics: boolean
    marketing: boolean
    /** When the choice was made (ms since epoch). */
    ts: number
}

export const CONSENT_COOKIE = "kk_consent"
/**
 * 2 is the wording that says marketing consent links browsing to an account.
 * Switching tracking on therefore asks everyone again: a yes given to the old
 * wording never covered that.
 *
 * 3 is the wording that says searches are counted without a name, and that
 * Marketing also saves searches to the account. Switching the search log on
 * asks everyone again (Lamont, 2026-12-30).
 */
export const CONSENT_VERSION = SEARCH_LOG_ENABLED ? 3 : TRACKING_ENABLED ? 2 : 1

/** Whether a GPC signal overrides the visitor's own marketing choice. */
export const GPC_OVERRIDES_CHOICE = !TRACKING_ENABLED
/** Fired on window after the choice changes. detail: ConsentChoice. */
export const CONSENT_CHANGE_EVENT = "kk:consent-change"
/** Fired on window to reopen the consent settings (the footer link). */
export const CONSENT_OPEN_EVENT = "kk:consent-open"

const MAX_AGE_SECONDS = 60 * 60 * 24 * 180 // ask again after about six months

/** True when the browser sends a Global Privacy Control signal. */
export function hasGlobalPrivacyControl(): boolean {
    if (typeof navigator === "undefined") return false
    return (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true
}

/** The stored choice, or null when the visitor has not chosen (or chose under an older version). */
export function readConsent(): ConsentChoice | null {
    if (typeof document === "undefined") return null
    const raw = document.cookie
        .split("; ")
        .find((part) => part.startsWith(`${CONSENT_COOKIE}=`))
        ?.slice(CONSENT_COOKIE.length + 1)
    if (!raw) return null
    try {
        const parsed = JSON.parse(decodeURIComponent(raw)) as Partial<ConsentChoice>
        if (parsed.v !== CONSENT_VERSION) return null
        return {
            v: CONSENT_VERSION,
            analytics: parsed.analytics === true,
            marketing: parsed.marketing === true,
            ts: typeof parsed.ts === "number" ? parsed.ts : 0,
        }
    } catch {
        return null
    }
}

/** Store a choice and tell the page. Before tracking is on, marketing is forced off under GPC. */
export function writeConsent(choice: { analytics: boolean; marketing: boolean }): ConsentChoice {
    const value: ConsentChoice = {
        v: CONSENT_VERSION,
        analytics: choice.analytics,
        marketing: choice.marketing && !(GPC_OVERRIDES_CHOICE && hasGlobalPrivacyControl()),
        ts: Date.now(),
    }
    const secure = typeof location !== "undefined" && location.protocol === "https:" ? "; Secure" : ""
    document.cookie =
        `${CONSENT_COOKIE}=${encodeURIComponent(JSON.stringify(value))}` +
        `; Path=/; Max-Age=${MAX_AGE_SECONDS}; SameSite=Lax${secure}`
    window.dispatchEvent(new CustomEvent<ConsentChoice>(CONSENT_CHANGE_EVENT, { detail: value }))
    return value
}

/** May this category run right now? False until the visitor opts in. */
export function hasConsent(category: ConsentCategory): boolean {
    const choice = readConsent()
    if (!choice) return false
    if (category === "marketing" && GPC_OVERRIDES_CHOICE && hasGlobalPrivacyControl()) return false
    return choice[category]
}

/** Reopen the consent settings panel. */
export function openConsentSettings(): void {
    window.dispatchEvent(new Event(CONSENT_OPEN_EVENT))
}
