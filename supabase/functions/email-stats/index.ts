/**
 * email-stats: READ-ONLY bridge to GoHighLevel's email totals (KD item 10,
 * docs/email-numbers-plan.md).
 *
 * Only the site's server may call it. It makes GET requests to GoHighLevel
 * and nothing else: it sends nothing, changes nothing, and never returns or
 * logs the key, contact details or what an email says beyond its subject.
 *
 * Actions (POST JSON):
 *   { action: "list", stopAtKnownBefore?: ISO date, known?: string[] }
 *     Kane's bulk emails (v3 list), newest first, plus any email campaigns.
 *     Paging stops at the first already-known email completed before
 *     stopAtKnownBefore, so later fills are cheap.
 *   { action: "stats", items: [{ source: "bulk-actions" | "email-campaigns", id }] }
 *     Totals for up to 10 emails. For bulk emails the id is the list row's
 *     sourceId (the row's own id returns all zeros; tested 2026-12-30).
 *
 * Caller check: the caller's key must be accepted by Supabase Auth's admin
 * endpoint, which only the service role passes. An exact match against this
 * function's own key would refuse the site, because Supabase gives functions
 * a newer-format key than the one the site holds.
 */

const BASE = "https://services.leadconnectorhq.com"
const PAGE = 20
const MAX_PAGES = 30
const MAX_STATS = 10
type J = Record<string, unknown>

const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })

async function isServiceRole(req: Request): Promise<boolean> {
    const bearer = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim()
    const url = Deno.env.get("SUPABASE_URL")
    if (!bearer || !url) return false
    try {
        const r = await fetch(`${url}/auth/v1/admin/users?per_page=1`, { headers: { apikey: bearer, Authorization: `Bearer ${bearer}` } })
        await r.body?.cancel()
        return r.status === 200
    } catch {
        return false
    }
}

/** A short error text with long ids and anything that looks like an email address taken out. */
function shortError(status: number, body: unknown): string {
    const o = (body ?? {}) as J
    const m = o.message ?? o.error ?? o.msg
    const s = Array.isArray(m) ? m.join("; ") : typeof m === "string" ? m : ""
    return `${status}${s ? ` ${s}` : ""}`.replace(/\S+@\S+/g, "<email>").replace(/[0-9a-zA-Z]{16,}/g, "<id>").slice(0, 200)
}

const str = (v: unknown, max = 300) => (typeof v === "string" && v ? v.slice(0, max) : null)

Deno.serve(async (req) => {
    if (req.method !== "POST") return json({ error: "POST only" }, 405)
    if (!(await isServiceRole(req))) return json({ error: "Forbidden" }, 403)

    const key = Deno.env.get("GHL_API_KEY") ?? ""
    const loc = Deno.env.get("GHL_LOCATION_ID") ?? ""
    if (!key || !loc) return json({ error: "GoHighLevel isn't configured" }, 500)

    async function get(path: string, version: string): Promise<{ status: number; body: unknown }> {
        const r = await fetch(`${BASE}${path}`, { method: "GET", headers: { Authorization: `Bearer ${key}`, Version: version, Accept: "application/json" } })
        const text = await r.text()
        let body: unknown = null
        try { body = JSON.parse(text) } catch { /* not JSON */ }
        return { status: r.status, body }
    }

    let input: J = {}
    try { input = await req.json() } catch { /* empty */ }

    if (input.action === "list") {
        const known = new Set(Array.isArray(input.known) ? (input.known as unknown[]).filter((x) => typeof x === "string") as string[] : [])
        const cutoff = typeof input.stopAtKnownBefore === "string" ? input.stopAtKnownBefore : null
        const emails: J[] = []
        const seen = new Set<string>()
        let total: number | null = null
        let error: string | null = null
        let pages = 0
        for (let offset = 0; pages < MAX_PAGES; offset += PAGE, pages++) {
            const r = await get(`/emails/locations/${loc}/campaigns/bulk-actions?limit=${PAGE}&offset=${offset}`, "v3")
            if (r.status !== 200) { error = `Bulk email list: ${shortError(r.status, r.body)}`; break }
            const b = (r.body ?? {}) as J
            if (typeof b.total === "number") total = b.total
            const rows = (Array.isArray(b.campaigns) ? b.campaigns : []) as J[]
            let fresh = 0
            let stop = false
            for (const row of rows) {
                const id = str(row.id, 100)
                if (!id || seen.has(id)) continue
                seen.add(id)
                fresh++
                const meta = (row.emailMetadata ?? {}) as J
                const completedAt = str(row.completedAt, 40)
                emails.push({
                    source: "bulk-actions",
                    id: str(row.sourceId, 100),
                    rowId: id,
                    name: str(row.name),
                    subject: str(meta.subject),
                    status: str(row.status, 40),
                    completedAt,
                    createdAt: str(row.createdAt, 40),
                    deleted: row.deleted === true,
                })
                const sid = str(row.sourceId, 100)
                if (cutoff && sid && known.has(sid) && completedAt && completedAt < cutoff) stop = true
            }
            // Stop at the end, at an already-known settled email, or if paging repeats itself.
            if (stop || rows.length < PAGE || fresh === 0 || (total !== null && seen.size >= total)) break
        }

        // Email campaigns (none on Kane's account as of 2026-12-30).
        const campaigns: J[] = []
        let campaignsError: string | null = null
        const c = await get(`/emails/schedule?locationId=${loc}`, "2021-07-28")
        if (c.status === 200) {
            const b = (c.body ?? {}) as J
            const rows = (Array.isArray(b.schedules) ? b.schedules : Array.isArray(b.campaigns) ? b.campaigns : Array.isArray(b.data) ? b.data : []) as J[]
            for (const row of rows) {
                const meta = (row.emailMetadata ?? {}) as J
                campaigns.push({
                    source: "email-campaigns",
                    id: str(row.sourceId, 100) ?? str(row.id, 100) ?? str(row._id, 100),
                    rowId: str(row.id, 100) ?? str(row._id, 100),
                    name: str(row.name),
                    subject: str(meta.subject) ?? str(row.subject),
                    status: str(row.status, 40),
                    completedAt: str(row.completedAt, 40) ?? str(row.sentAt, 40),
                    createdAt: str(row.createdAt, 40),
                    deleted: row.deleted === true,
                })
            }
        } else {
            campaignsError = `Email campaigns list: ${shortError(c.status, c.body)}`
        }
        return json({ emails, total, pages: pages + 1, error, campaigns, campaignsError })
    }

    if (input.action === "stats") {
        const items = (Array.isArray(input.items) ? input.items : []) as J[]
        if (items.length > MAX_STATS) return json({ error: `At most ${MAX_STATS} emails a call` }, 400)
        const results: J[] = []
        for (const it of items) {
            const source = it.source === "email-campaigns" ? "email-campaigns" : it.source === "bulk-actions" ? "bulk-actions" : null
            const id = typeof it.id === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(it.id) ? it.id : null
            if (!source || !id) { results.push({ source: it.source ?? null, id: it.id ?? null, error: "Bad source or id" }); continue }
            let r = await get(`/emails/locations/${loc}/campaigns/stats/${source}/${id}`, "v3")
            let via = "v3"
            if (r.status !== 200) {
                const v2 = await get(`/emails/public/v2/locations/${loc}/campaigns/stats/${source}/${id}`, "2021-07-28")
                if (v2.status === 200) { r = v2; via = "v2" }
            }
            if (r.status !== 200) { results.push({ source, id, error: shortError(r.status, r.body) }); continue }
            const s = (((r.body ?? {}) as J).stats ?? {}) as J
            const n = (k: string) => (typeof s[k] === "number" && Number.isFinite(s[k]) ? Math.max(0, Math.round(s[k] as number)) : 0)
            results.push({
                source, id, via,
                stats: {
                    sent: n("sent"), accepted: n("accepted"), delivered: n("delivered"), opened: n("opened"), clicked: n("clicked"),
                    unsubscribed: n("unsubscribed"), complained: n("complained"), hardBounced: n("permanentFail"),
                    softBounced: n("temporaryFail"), rejected: n("rejected"), failed: n("failed"), replied: n("replied"),
                },
            })
        }
        return json({ results })
    }

    return json({ error: "Unknown action" }, 400)
})
