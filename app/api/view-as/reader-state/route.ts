import { NextRequest, NextResponse } from "next/server"
import { getViewerContext } from "@/lib/view-as/server"
import { loadReadingFacts } from "@/lib/reading/server"
import { readingAccess } from "@/lib/reading/rules"

/**
 * The reader's per-user state for the member an admin is currently viewing as.
 *
 * The reader is a client component that queries Supabase from the browser, so
 * left alone it would show the *admin's* progress, bookmarks and highlights on
 * top of the member's book. It calls this instead while a view is active; with
 * no view active the endpoint refuses and the reader keeps its normal path
 * untouched.
 */
export async function GET(request: NextRequest) {
    const { isViewingAs, userId, db } = await getViewerContext()

    if (!isViewingAs || !userId) {
        return NextResponse.json({ error: "No active View As session" }, { status: 400 })
    }

    const bookId = new URL(request.url).searchParams.get("bookId")
    if (!bookId) {
        return NextResponse.json({ error: "bookId is required" }, { status: 400 })
    }

    const [facts, progressRes, bookmarksRes, highlightsRes] = await Promise.all([
        loadReadingFacts(db, userId, bookId),
        db.from("reading_progress").select("current_page").eq("user_id", userId).eq("book_id", bookId).maybeSingle(),
        db.from("bookmarks").select("*").eq("user_id", userId).eq("book_id", bookId),
        db.from("highlights").select("*").eq("user_id", userId).eq("book_id", bookId),
    ])

    return NextResponse.json({
        // Whether the member may read it, by the reader's own rule
        // (lib/reading/rules.ts: library, or a Book Club selection for members).
        // The admin viewing may read anything, so the reader reproduces the
        // refusal the member would have hit.
        owned: readingAccess(facts) !== null,
        progress: progressRes.data ?? null,
        bookmarks: bookmarksRes.data ?? [],
        highlights: highlightsRes.data ?? [],
    })
}
