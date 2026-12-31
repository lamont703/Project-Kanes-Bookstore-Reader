/**
 * Who may read a book in the reader, and how its files are reached.
 *
 * Pure: no database, no network. lib/reading/server.ts gathers the facts and
 * signs the links; scripts/test-reading-access.ts checks these rules.
 *
 * The same rule is written in SQL as public.can_read_book() (see
 * supabase/proposed/reading_access.sql), which the database applies to
 * book_pages and book_illustrations. Keep the two in step.
 *
 * Security item 2 (Dec 30 review): until those live changes run, anyone can
 * read every published book's pages and page images without paying.
 */

export const READING_TIME_ZONE = "America/New_York"

/** How long a page or illustration link works. The reader renews them before then. */
export const LINK_SECONDS = 60 * 60

/** The private folders that hold what's inside a book. Covers stay public. */
export const BOOK_FILE_BUCKETS = ["book-pages", "book-illustrations"] as const
export type BookFileBucket = (typeof BOOK_FILE_BUCKETS)[number]

const MONTHS = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
]

export type ReadingReason = "admin" | "employee" | "library" | "book_club"

export interface ReadingFacts {
    role: string | null
    /** The account was deleted: never reads. */
    deleted: boolean
    book: { status: string; deletedAt: string | null; productType: string } | null
    /** A user_library row for this person and book: bought, gift, sign-up pick or monthly. */
    inLibrary: boolean
    /** plan premium + status active (cancelled-but-paid-up members are still active). */
    activeMember: boolean
    /** This book's Book Club months, as { month: "March", year: 2026 }. */
    selections: { month: string; year: number }[]
}

/** Year and month (1-12) right now in the store's time zone. */
export function storeMonth(now: Date = new Date()): { year: number; month: number } {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: READING_TIME_ZONE, year: "numeric", month: "numeric" }).formatToParts(now)
    return {
        year: Number(parts.find((p) => p.type === "year")?.value),
        month: Number(parts.find((p) => p.type === "month")?.value),
    }
}

/**
 * A selection members may read: this month's or an earlier one. Upcoming months
 * stay closed, as the Book Club page shows them (no Read button).
 */
export function selectionIsOpen(sel: { month: string; year: number }, now: Date = new Date()): boolean {
    const m = MONTHS.indexOf(sel.month) + 1
    if (m < 1 || !Number.isInteger(sel.year)) return false
    const cur = storeMonth(now)
    return sel.year < cur.year || (sel.year === cur.year && m <= cur.month)
}

/** Why this person may read this book, or null if they may not. */
export function readingAccess(f: ReadingFacts, now: Date = new Date()): ReadingReason | null {
    if (f.deleted || !f.book) return null
    // The reader only opens books, never merch, and never a retired book.
    if (f.book.productType !== "book" || f.book.deletedAt) return null
    const published = f.book.status === "published"

    if (f.role === "admin") return "admin"
    // Employees keep what they could open before (published books), for catalog checks.
    if (f.role === "employee" && published) return "employee"
    // Owned however it arrived: purchase, admin gift, sign-up pick, monthly pick.
    if (f.inLibrary) return "library"
    // Members read the Book Club books from this month back, as the Book Club page offers.
    if (f.activeMember && published && f.selections.some((s) => selectionIsOpen(s, now))) return "book_club"
    return null
}

/**
 * Where a stored file link points inside our storage. The stored links are
 * the public form (/storage/v1/object/public/<bucket>/<path>); a signed
 * (/object/sign/) link is accepted too. Anything else isn't one of ours.
 */
export function storagePath(url: string | null | undefined): { bucket: BookFileBucket; path: string } | null {
    if (!url) return null
    const m = url.match(/\/storage\/v1\/object\/(?:public|sign)\/([a-z0-9-]+)\/([^?#\s)"']+)/i)
    if (!m) return null
    const bucket = m[1] as BookFileBucket
    if (!BOOK_FILE_BUCKETS.includes(bucket)) return null
    let path = m[2]
    try {
        path = decodeURIComponent(path)
    } catch {
        // keep it as stored
    }
    return { bucket, path }
}

/** Every storage link of ours inside a page's text (its ![Illustration](…) images). */
export function linksInText(text: string | null | undefined): string[] {
    if (!text) return []
    const found = text.match(/https?:\/\/[^\s)"'<>]+\/storage\/v1\/object\/(?:public|sign)\/[^\s)"'<>]+/gi) ?? []
    return found.filter((u) => storagePath(u) !== null)
}

/** The same text with each of our links swapped for its signed one. Links with no signed one are removed. */
export function swapLinksInText(text: string | null | undefined, signed: (url: string) => string | null): string | null {
    if (text == null) return text ?? null
    return text.replace(/https?:\/\/[^\s)"'<>]+\/storage\/v1\/object\/(?:public|sign)\/[^\s)"'<>]+/gi, (url) => {
        if (storagePath(url) === null) return url
        return signed(url) ?? ""
    })
}
