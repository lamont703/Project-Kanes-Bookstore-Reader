/**
 * Include or Leave out one GoHighLevel email on Insights → Email
 * (docs/email-numbers-plan.md). Body: { include: true | false | null };
 * null goes back to the rules. The choice always wins over the rules and
 * survives refreshes. Real admins only: View As can't change it.
 */

import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-api"
import { getViewerContext } from "@/lib/view-as/server"

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
    const ctx = await requireAdmin()
    if (!ctx) return NextResponse.json({ error: "Admins only" }, { status: 403 })
    if ((await getViewerContext()).viewingAs) return NextResponse.json({ error: "Not available while viewing as someone else" }, { status: 403 })

    const { id } = await params
    if (!/^\d{1,18}$/.test(id)) return NextResponse.json({ error: "Unknown email" }, { status: 400 })
    const body = await request.json().catch(() => null)
    const include = body?.include
    if (include !== true && include !== false && include !== null) return NextResponse.json({ error: "include must be true, false or null" }, { status: 400 })

    const { data, error } = await ctx.admin.from("ghl_email_stats").update({ include_override: include }).eq("id", Number(id)).select("id")
    if (error) return NextResponse.json({ error: "Couldn't save the choice" }, { status: 500 })
    if (!data?.length) return NextResponse.json({ error: "Unknown email" }, { status: 404 })
    return NextResponse.json({ ok: true })
}
