/**
 * Insights → Email: the log of emails sent to interest groups. An admin logs
 * each send after sending it in GoHighLevel, and types in its opens and clicks
 * from GoHighLevel's report later (decided 2026-12-30). Admins only.
 *
 *   POST   { tag, campaign, sentAt, recipients?, note? }   log a send
 *   PATCH  { id, opened?, clicked?, recipients? }          add GoHighLevel's numbers
 *   DELETE { id }                                          remove a mistaken entry
 */

import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-api"

const TAG_RE = /^interest-(genre|crew)-[a-z0-9-]{1,60}$/
const CAMPAIGN_RE = /^[a-z0-9-]{1,100}$/

function count(v: unknown): number | null | undefined {
    if (v === undefined) return undefined
    if (v === null || v === "") return null
    const n = Number(v)
    return Number.isInteger(n) && n >= 0 && n <= 10_000_000 ? n : undefined
}

export async function POST(request: Request) {
    const ctx = await requireAdmin()
    if (!ctx) return NextResponse.json({ error: "Admins only" }, { status: 403 })
    const b = await request.json().catch(() => null)

    const tag = typeof b?.tag === "string" ? b.tag : ""
    const campaign = typeof b?.campaign === "string" ? b.campaign.trim().toLowerCase() : ""
    const sentAt = typeof b?.sentAt === "string" ? new Date(b.sentAt) : null
    const recipients = count(b?.recipients)
    const note = typeof b?.note === "string" ? b.note.trim().slice(0, 500) : ""

    if (!TAG_RE.test(tag)) return NextResponse.json({ error: "Choose a group." }, { status: 400 })
    if (!CAMPAIGN_RE.test(campaign)) return NextResponse.json({ error: "The campaign name can only use lower-case letters, digits and dashes, like sports-20270115." }, { status: 400 })
    if (!sentAt || Number.isNaN(sentAt.getTime())) return NextResponse.json({ error: "Give the date it was sent." }, { status: 400 })
    if (recipients === undefined) return NextResponse.json({ error: "Recipients must be a whole number." }, { status: 400 })

    const { data, error } = await ctx.admin
        .from("email_sends")
        .insert({ tag, campaign, sent_at: sentAt.toISOString(), recipients, note: note || null, created_by: ctx.user.id })
        .select("id")
        .single()
    if (error) return NextResponse.json({ error: "Couldn't log the send." }, { status: 500 })
    return NextResponse.json({ id: data.id })
}

export async function PATCH(request: Request) {
    const ctx = await requireAdmin()
    if (!ctx) return NextResponse.json({ error: "Admins only" }, { status: 403 })
    const b = await request.json().catch(() => null)

    const id = Number(b?.id)
    if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Unknown send" }, { status: 400 })
    const update: Record<string, number | null> = {}
    for (const key of ["opened", "clicked", "recipients"] as const) {
        const n = count(b?.[key])
        if (n === undefined && b?.[key] !== undefined) return NextResponse.json({ error: `${key} must be a whole number.` }, { status: 400 })
        if (n !== undefined) update[key] = n
    }
    if (!Object.keys(update).length) return NextResponse.json({ error: "Nothing to change" }, { status: 400 })

    const { error } = await ctx.admin.from("email_sends").update(update).eq("id", id)
    if (error) return NextResponse.json({ error: "Couldn't save the numbers." }, { status: 500 })
    return NextResponse.json({ ok: true })
}

export async function DELETE(request: Request) {
    const ctx = await requireAdmin()
    if (!ctx) return NextResponse.json({ error: "Admins only" }, { status: 403 })
    const b = await request.json().catch(() => null)
    const id = Number(b?.id)
    if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Unknown send" }, { status: 400 })

    const { error } = await ctx.admin.from("email_sends").delete().eq("id", id)
    if (error) return NextResponse.json({ error: "Couldn't remove it." }, { status: 500 })
    return NextResponse.json({ ok: true })
}
