/**
 * The collector for first-party tracking (lib/analytics/track.ts posts here).
 *
 * It always answers 204 at once, whatever happens, so tracking can never slow
 * down or break a page. Everything the browser sends is re-checked here:
 *   - Consent comes from the kk_consent cookie, not the request body. No
 *     analytics consent, nothing is written.
 *   - Event names, paths and props are checked against fixed lists; the page
 *     type is worked out here from the path. Admin and preview pages are dropped.
 *   - The account comes from the sign-in cookie, and is attached only when the
 *     visitor also has marketing consent on (decided 2026-12-29). Without it
 *     the events are anonymous and are never linked later.
 *   - Device and location come from the request headers. No IP address is kept.
 * The write goes through analytics_record() with the service role. Until that
 * function exists (migration 20261231000000), the write fails quietly.
 */

import { NextRequest } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { CONSENT_COOKIE, CONSENT_VERSION } from "@/lib/consent"
import {
    EVENT_NAMES,
    MAX_EVENTS_PER_BATCH,
    PROP_KEYS,
    TRACKING_ENABLED,
    UUID_RE,
    isUntrackedPath,
    pageTypeOf,
    type EventName,
} from "@/lib/analytics/config"

const MAX_BODY_BYTES = 32_000
const BOT_RE = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|headless|lighthouse|monitor|curl|wget|python-requests/i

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

function deviceFrom(ua: string): "mobile" | "tablet" | "desktop" | null {
    if (!ua) return null
    if (/ipad|tablet|kindle|silk|playbook|(android(?!.*mobile))/i.test(ua)) return "tablet"
    if (/mobi|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(ua)) return "mobile"
    return "desktop"
}

function header(request: NextRequest, name: string, max: number): string | null {
    const v = request.headers.get(name)
    if (!v) return null
    try {
        return decodeURIComponent(v).slice(0, max) || null
    } catch {
        return v.slice(0, max) || null
    }
}

const str = (v: unknown, max: number): string | null => (typeof v === "string" && v.length ? v.slice(0, max) : null)

function cleanPath(v: unknown): string | null {
    if (typeof v !== "string" || !v.startsWith("/")) return null
    // Paths only: never a query string, which can carry email addresses or tokens.
    return v.split(/[?#]/)[0].slice(0, 300)
}

function cleanProps(v: unknown): Record<string, string | number> {
    const out: Record<string, string | number> = {}
    if (!v || typeof v !== "object" || Array.isArray(v)) return out
    for (const key of PROP_KEYS) {
        const value = (v as Record<string, unknown>)[key]
        if (typeof value === "string" && value.trim()) out[key] = value.trim().slice(0, 100)
        else if (typeof value === "number" && Number.isFinite(value)) out[key] = Math.max(0, Math.min(1_000_000, Math.round(value)))
    }
    return out
}

export async function POST(request: NextRequest) {
    if (!TRACKING_ENABLED) return done()
    try {
        const consent = consentFrom(request)
        if (!consent.analytics) return done()

        const ua = request.headers.get("user-agent") ?? ""
        if (!ua || BOT_RE.test(ua)) return done()

        const text = await request.text()
        if (text.length > MAX_BODY_BYTES) return done()
        const body = JSON.parse(text) as Record<string, unknown>

        const visitorId = typeof body.visitor_id === "string" && UUID_RE.test(body.visitor_id) ? body.visitor_id : null
        const sessionId = typeof body.session_id === "string" && UUID_RE.test(body.session_id) ? body.session_id : null
        if (!visitorId || !sessionId || !Array.isArray(body.events)) return done()

        const now = Date.now()
        const events = body.events.slice(0, MAX_EVENTS_PER_BATCH).flatMap((raw) => {
            const e = raw as Record<string, unknown>
            const name = e?.name as EventName
            const path = cleanPath(e?.path)
            if (!EVENT_NAMES.includes(name) || !path || isUntrackedPath(path)) return []
            const at = typeof e.at === "number" && Number.isFinite(e.at) && Math.abs(now - e.at) < 3_600_000 ? e.at : now
            const bookId = typeof e.book_id === "string" && UUID_RE.test(e.book_id) ? e.book_id : null
            return [{ name, at, path, page_type: pageTypeOf(path), book_id: bookId, props: cleanProps(e.props) }]
        })
        if (!events.length) return done()

        // The account is attached only with marketing consent on.
        let userId: string | null = null
        if (consent.marketing) {
            const supabase = await createClient()
            const { data } = await supabase.auth.getUser()
            userId = data.user?.id ?? null
        }

        const s = (body.session ?? {}) as Record<string, unknown>
        const session = {
            landing_path: cleanPath(s.landing_path),
            referrer_host: str(s.referrer_host, 200),
            utm_source: str(s.utm_source, 100),
            utm_medium: str(s.utm_medium, 100),
            utm_campaign: str(s.utm_campaign, 100),
            device: deviceFrom(ua),
            country: header(request, "x-vercel-ip-country", 2),
            region: header(request, "x-vercel-ip-country-region", 10),
            city: header(request, "x-vercel-ip-city", 100),
        }

        const { error } = await createAdminClient().rpc("analytics_record", {
            p: { visitor_id: visitorId, session_id: sessionId, user_id: userId, linkable: consent.marketing, session, events },
        })
        if (error && !warned) {
            // Logged once per server instance, without the batch: it can hold what someone searched for.
            warned = true
            console.warn("[analytics] write failed:", error.code ?? "", error.message)
        }
    } catch {
        // Malformed batch or a database hiccup: drop it.
    }
    return done()
}
