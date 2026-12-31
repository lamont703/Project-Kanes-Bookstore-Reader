import "server-only"
import type { SupabaseClient } from "@supabase/supabase-js"
import {
    LINK_SECONDS, linksInText, readingAccess, storagePath, swapLinksInText,
    type BookFileBucket, type ReadingFacts, type ReadingReason,
} from "./rules"

/**
 * The reader's server half: decides who may read, then hands back the book's
 * pages with links that stop working after LINK_SECONDS.
 *
 * Takes the service-role client. It reads user_library, user_subscriptions and
 * book_pages for someone else's book, so it must decide access itself before
 * returning anything.
 */

export interface ReaderPage {
    id: string
    book_id: string
    page_number: number
    page_image_url: string
    content: string | null
    word_count: number
}

export interface ReaderBook {
    book: { id: string; title: string; author: string; isPdf: boolean }
    pages: ReaderPage[]
    illustrations: { id: string; page_number: number; position_index: number; image_url: string; caption: string | null }[]
    /** When the links stop working (ms since 1970). The reader renews them before this. */
    expiresAt: number
    reason: ReadingReason
}

export async function loadReadingFacts(admin: SupabaseClient, userId: string, bookId: string): Promise<ReadingFacts> {
    const [userRes, bookRes, libraryRes, memberRes, selRes] = await Promise.all([
        admin.from("users").select("role, deleted_at").eq("id", userId).maybeSingle(),
        admin.from("books").select("status, deleted_at, product_type").eq("id", bookId).maybeSingle(),
        admin.from("user_library").select("id").eq("user_id", userId).eq("book_id", bookId).limit(1),
        admin.from("user_subscriptions").select("id").eq("user_id", userId).eq("plan", "premium").eq("status", "active").limit(1),
        admin.from("book_club_selections").select("month, year").eq("book_id", bookId),
    ])
    for (const r of [userRes, bookRes, libraryRes, memberRes, selRes]) {
        if (r.error) throw new Error(`Could not check reading access: ${r.error.message}`)
    }
    const book = bookRes.data
    return {
        role: userRes.data?.role ?? null,
        deleted: !userRes.data || userRes.data.deleted_at != null,
        book: book ? { status: String(book.status), deletedAt: book.deleted_at, productType: String(book.product_type) } : null,
        inLibrary: (libraryRes.data?.length ?? 0) > 0,
        activeMember: (memberRes.data?.length ?? 0) > 0,
        selections: (selRes.data ?? []).map((s) => ({ month: String(s.month), year: Number(s.year) })),
    }
}

/** Signs every link of ours in one call per folder. Returns stored link → signed link. */
async function signAll(admin: SupabaseClient, urls: string[]): Promise<Map<string, string>> {
    const byBucket = new Map<BookFileBucket, Map<string, string[]>>()
    for (const url of new Set(urls)) {
        const at = storagePath(url)
        if (!at) continue
        const paths = byBucket.get(at.bucket) ?? new Map<string, string[]>()
        paths.set(at.path, [...(paths.get(at.path) ?? []), url])
        byBucket.set(at.bucket, paths)
    }
    const out = new Map<string, string>()
    await Promise.all(
        [...byBucket].map(async ([bucket, paths]) => {
            const list = [...paths.keys()]
            const { data, error } = await admin.storage.from(bucket).createSignedUrls(list, LINK_SECONDS)
            if (error) throw new Error(`Could not open the book's files: ${error.message}`)
            for (const item of data ?? []) {
                if (!item.path || !item.signedUrl || item.error) continue
                for (const url of paths.get(item.path) ?? []) out.set(url, item.signedUrl)
            }
        }),
    )
    return out
}

/**
 * The book for this reader, or why not: "not_found" (no such book, merch or
 * retired) or "forbidden" (exists, but this person may not read it).
 */
export async function loadBookForReader(
    admin: SupabaseClient,
    userId: string,
    bookId: string,
    now: Date = new Date(),
): Promise<{ ok: ReaderBook } | { error: "not_found" | "forbidden" }> {
    const facts = await loadReadingFacts(admin, userId, bookId)
    if (!facts.book || facts.book.productType !== "book" || facts.book.deletedAt) return { error: "not_found" }
    const reason = readingAccess(facts, now)
    if (!reason) return { error: "forbidden" }

    const [bookRes, pagesRes, illusRes] = await Promise.all([
        admin.from("books").select("id, title, author, book_file_url").eq("id", bookId).single(),
        admin
            .from("book_pages")
            .select("id, book_id, page_number, page_image_url, content, word_count")
            .eq("book_id", bookId)
            .order("page_number", { ascending: true }),
        admin.from("book_illustrations").select("id, page_number, position_index, image_url, caption").eq("book_id", bookId),
    ])
    if (bookRes.error) throw new Error(`Could not load the book: ${bookRes.error.message}`)
    if (pagesRes.error) throw new Error(`Could not load the pages: ${pagesRes.error.message}`)
    if (illusRes.error) throw new Error(`Could not load the illustrations: ${illusRes.error.message}`)

    const pages = pagesRes.data ?? []
    const illustrations = illusRes.data ?? []
    const expiresAt = now.getTime() + LINK_SECONDS * 1000
    const signed = await signAll(admin, [
        ...pages.map((p) => p.page_image_url),
        ...pages.flatMap((p) => linksInText(p.content)),
        ...illustrations.map((i) => i.image_url),
    ])
    // A file of ours we couldn't sign is left out rather than shown as a broken public link.
    const swap = (url: string) => (storagePath(url) ? (signed.get(url) ?? "") : url)

    return {
        ok: {
            book: {
                id: bookRes.data.id,
                title: bookRes.data.title,
                author: bookRes.data.author,
                // Only whether it's a PDF: the original file's address isn't the reader's business.
                isPdf: Boolean(bookRes.data.book_file_url?.toLowerCase().endsWith(".pdf")),
            },
            pages: pages.map((p) => ({
                ...p,
                page_image_url: swap(p.page_image_url),
                content: swapLinksInText(p.content, (u) => signed.get(u) ?? null),
            })),
            illustrations: illustrations.map((i) => ({ ...i, image_url: swap(i.image_url) })),
            expiresAt,
            reason,
        },
    }
}
