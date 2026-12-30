/**
 * The browser half of first-party tracking.
 *
 * track() does nothing unless tracking is switched on (lib/analytics/config.ts)
 * and the visitor has opted in to analytics. It never throws and never waits:
 * events are queued and sent in small batches to /api/t, with sendBeacon when
 * the page is being left so the last few aren't lost.
 *
 * Whether browsing is linked to the signed-in account is not decided here. The
 * server reads the consent cookie and the sign-in cookie itself (app/api/t).
 */

import { hasConsent } from "@/lib/consent"
import {
    MAX_EVENTS_PER_BATCH,
    SESSION_COOKIE,
    SESSION_IDLE_MS,
    TRACKING_ENABLED,
    UUID_RE,
    isUntrackedPath,
    VISITOR_COOKIE,
    VISITOR_MAX_AGE_SECONDS,
    type EventName,
    type EventProps,
} from "./config"

interface QueuedEvent {
    name: EventName
    at: number
    path: string
    book_id: string | null
    props: EventProps
}

interface SessionInfo {
    landing_path: string
    referrer_host: string | null
    utm_source: string | null
    utm_medium: string | null
    utm_campaign: string | null
}

let queue: QueuedEvent[] = []
let pendingSession: SessionInfo | null = null
let timer: ReturnType<typeof setTimeout> | null = null
let listening = false

function readCookie(name: string): string | null {
    const part = document.cookie.split("; ").find((p) => p.startsWith(`${name}=`))
    return part ? decodeURIComponent(part.slice(name.length + 1)) : null
}

function writeCookie(name: string, value: string, maxAgeSeconds: number) {
    const secure = location.protocol === "https:" ? "; Secure" : ""
    document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSeconds}; SameSite=Lax${secure}`
}

function newId(): string {
    return crypto.randomUUID()
}

function visitorId(): string {
    const existing = readCookie(VISITOR_COOKIE)
    if (existing && UUID_RE.test(existing)) return existing
    const id = newId()
    writeCookie(VISITOR_COOKIE, id, VISITOR_MAX_AGE_SECONDS)
    return id
}

/** The current visit's id, and whether this call started a new one. */
function sessionId(now: number): { id: string; isNew: boolean } {
    const raw = readCookie(SESSION_COOKIE)
    const [id, last] = raw?.split(".") ?? []
    const fresh = id && UUID_RE.test(id) && now - Number(last) < SESSION_IDLE_MS
    const sid = fresh ? id : newId()
    writeCookie(SESSION_COOKIE, `${sid}.${now}`, Math.ceil(SESSION_IDLE_MS / 1000))
    return { id: sid, isNew: !fresh }
}

function sessionInfo(): SessionInfo {
    const params = new URLSearchParams(location.search)
    const utm = (k: string) => params.get(k)?.slice(0, 100) || null
    let referrer: string | null = null
    try {
        const host = document.referrer ? new URL(document.referrer).hostname : ""
        referrer = host && host !== location.hostname ? host.slice(0, 200) : null
    } catch {
        referrer = null
    }
    return {
        landing_path: location.pathname.slice(0, 300),
        referrer_host: referrer,
        utm_source: utm("utm_source"),
        utm_medium: utm("utm_medium"),
        utm_campaign: utm("utm_campaign"),
    }
}

function send(useBeacon: boolean) {
    if (timer) {
        clearTimeout(timer)
        timer = null
    }
    if (!queue.length) return
    const vid = readCookie(VISITOR_COOKIE)
    const raw = readCookie(SESSION_COOKIE)
    const sid = raw?.split(".")[0]
    if (!vid || !sid) {
        queue = []
        return
    }
    const events = queue.splice(0, MAX_EVENTS_PER_BATCH)
    const body = JSON.stringify({ visitor_id: vid, session_id: sid, session: pendingSession, events })
    pendingSession = null
    try {
        if (useBeacon && navigator.sendBeacon) {
            navigator.sendBeacon("/api/t", new Blob([body], { type: "application/json" }))
        } else {
            fetch("/api/t", { method: "POST", body, keepalive: true, headers: { "Content-Type": "application/json" } }).catch(() => {})
        }
    } catch {
        // Tracking must never break the page.
    }
    if (queue.length) send(useBeacon)
}

function listen() {
    if (listening) return
    listening = true
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") send(true)
    })
    window.addEventListener("pagehide", () => send(true))
}

/** Record one event. Safe to call anywhere in the browser; a no-op without consent. */
export function track(name: EventName, data: { bookId?: string | null; props?: EventProps } = {}) {
    try {
        if (!TRACKING_ENABLED || typeof window === "undefined" || !hasConsent("analytics")) return
        if (isUntrackedPath(location.pathname)) return
        listen()
        const now = Date.now()
        visitorId()
        const session = sessionId(now)
        const path = location.pathname.slice(0, 300)
        if (session.isNew) {
            pendingSession = sessionInfo()
            queue.push({ name: "session_start", at: now, path, book_id: null, props: {} })
        }
        queue.push({ name, at: now, path, book_id: data.bookId ?? null, props: data.props ?? {} })
        if (queue.length >= 20) send(false)
        else if (!timer) timer = setTimeout(() => send(false), 2000)
    } catch {
        // Tracking must never break the page.
    }
}

/**
 * Analytics consent was withdrawn: stop and forget this browser's ids.
 * What was already recorded stays (decided 2026-12-29); nothing new is sent.
 */
/**
 * Marketing was just turned off: tell the site, so any interest group this
 * person joined by browsing ends straight away (docs/interest-groups-plan.md).
 * Sends this browser's visitor id, read now, before anything clears it.
 */
export function reportMarketingOff() {
    if (!TRACKING_ENABLED || typeof window === "undefined") return
    const visitorId = readCookie(VISITOR_COOKIE)
    try {
        void fetch("/api/consent/marketing-off", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(visitorId ? { visitorId } : {}),
            credentials: "same-origin",
            keepalive: true,
        }).catch(() => {})
    } catch {
        // Nothing to do: the groups still end within 90 days.
    }
}

export function stopTracking() {
    queue = []
    pendingSession = null
    if (timer) clearTimeout(timer)
    timer = null
    if (typeof document === "undefined") return
    writeCookie(VISITOR_COOKIE, "", 0)
    writeCookie(SESSION_COOKIE, "", 0)
}
