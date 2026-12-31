import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { loadBookForReader } from "@/lib/reading/server"

/**
 * GET /api/read/<bookId>: the book for the reader, if the signed-in person may
 * read it, with page and illustration links that work for an hour.
 *
 * Who may read is lib/reading/rules.ts: admins, employees (published books),
 * whoever has it in their library (bought, gift, sign-up pick), and active Book
 * Club members for this month's and earlier selections.
 *
 * During View As the signed-in person is still the admin, so this answers as the
 * admin; the reader then refuses on the member's behalf (api/view-as/reader-state).
 */
export const dynamic = "force-dynamic"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const NO_STORE = { "Cache-Control": "private, no-store" }

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    if (!UUID.test(id)) return NextResponse.json({ error: "Book not found" }, { status: 404, headers: NO_STORE })

    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: "Please sign in to read this book." }, { status: 401, headers: NO_STORE })

    try {
        const result = await loadBookForReader(createAdminClient(), user.id, id)
        if ("error" in result) {
            return result.error === "not_found"
                ? NextResponse.json({ error: "Book not found" }, { status: 404, headers: NO_STORE })
                : NextResponse.json({ error: "This book isn't in your library." }, { status: 403, headers: NO_STORE })
        }
        return NextResponse.json(result.ok, { headers: NO_STORE })
    } catch (error) {
        console.error(`[read] ${id}:`, error instanceof Error ? error.message : error)
        return NextResponse.json({ error: "The book couldn't be opened. Please try again." }, { status: 500, headers: NO_STORE })
    }
}
