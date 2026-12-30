/**
 * Lift a block: let the site put back an interest tag that someone removed by
 * hand in GoHighLevel. It goes back on at the next update. Admins only.
 */

import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-api"
import { UUID_RE } from "@/lib/analytics/config"

const TAG_RE = /^interest-(genre|crew)-[a-z0-9-]{1,60}$/

export async function DELETE(request: Request) {
    const ctx = await requireAdmin()
    if (!ctx) return NextResponse.json({ error: "Admins only" }, { status: 403 })

    const body = await request.json().catch(() => null)
    const userId = typeof body?.userId === "string" ? body.userId : ""
    const tag = typeof body?.tag === "string" ? body.tag : ""
    if (!UUID_RE.test(userId) || !TAG_RE.test(tag)) return NextResponse.json({ error: "Unknown block" }, { status: 400 })

    const { error, count } = await ctx.admin.from("interest_tag_blocks").delete({ count: "exact" }).eq("user_id", userId).eq("tag", tag)
    if (error) return NextResponse.json({ error: "Couldn't lift the block." }, { status: 500 })
    return NextResponse.json({ lifted: count ?? 0 })
}
