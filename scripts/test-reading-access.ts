/**
 * Checks for who may read a book and how its file links are swapped
 * (lib/reading/rules.ts, security item 2).
 *
 *   npx tsx scripts/test-reading-access.ts
 *
 * Offline only: no database, storage or network.
 */

import {
    linksInText, readingAccess, selectionIsOpen, storagePath, storeMonth, swapLinksInText, type ReadingFacts,
} from "../lib/reading/rules"

let failed = 0
let passed = 0
function check(name: string, ok: boolean, detail?: unknown) {
    if (ok) passed++
    else { failed++; console.log(`FAIL ${name}`, detail ?? "") }
}

// 2026-12-30 18:00 UTC is 1pm in New York: December 2026.
const NOW = new Date("2026-12-30T18:00:00Z")
const BOOK = { status: "published", deletedAt: null, productType: "book" }
const base: ReadingFacts = { role: "reader", deleted: false, book: BOOK, inLibrary: false, activeMember: false, selections: [] }
const f = (over: Partial<ReadingFacts>): ReadingFacts => ({ ...base, ...over })

// --- who may read
check("stranger refused", readingAccess(f({}), NOW) === null)
check("owner reads", readingAccess(f({ inLibrary: true }), NOW) === "library")
check("owner reads an unpublished book they own", readingAccess(f({ inLibrary: true, book: { ...BOOK, status: "draft" } }), NOW) === "library")
check("owner refused once retired", readingAccess(f({ inLibrary: true, book: { ...BOOK, deletedAt: "2026-12-01" } }), NOW) === null)
check("merch never opens", readingAccess(f({ inLibrary: true, book: { ...BOOK, productType: "merch" } }), NOW) === null)
check("deleted account refused", readingAccess(f({ inLibrary: true, deleted: true }), NOW) === null)
check("no such book", readingAccess(f({ book: null, role: "admin" }), NOW) === null)
check("admin reads drafts", readingAccess(f({ role: "admin", book: { ...BOOK, status: "draft" } }), NOW) === "admin")
check("employee reads published", readingAccess(f({ role: "employee" }), NOW) === "employee")
check("employee refused on drafts", readingAccess(f({ role: "employee", book: { ...BOOK, status: "draft" } }), NOW) === null)
check("member reads this month's pick", readingAccess(f({ activeMember: true, selections: [{ month: "December", year: 2026 }] }), NOW) === "book_club")
check("member reads a past pick", readingAccess(f({ activeMember: true, selections: [{ month: "March", year: 2026 }] }), NOW) === "book_club")
check("member refused an upcoming pick", readingAccess(f({ activeMember: true, selections: [{ month: "January", year: 2027 }] }), NOW) === null)
check("member refused a non-pick", readingAccess(f({ activeMember: true }), NOW) === null)
check("member refused an unpublished pick", readingAccess(f({ activeMember: true, book: { ...BOOK, status: "draft" }, selections: [{ month: "March", year: 2026 }] }), NOW) === null)
check("ex-member refused a pick", readingAccess(f({ selections: [{ month: "March", year: 2026 }] }), NOW) === null)
check("ex-member keeps their own books", readingAccess(f({ inLibrary: true, selections: [{ month: "March", year: 2026 }] }), NOW) === "library")

// --- months, in New York time
check("store month Dec 2026", JSON.stringify(storeMonth(NOW)) === JSON.stringify({ year: 2026, month: 12 }))
// 2027-01-01 03:00 UTC is still Dec 31 in New York.
check("still December in New York", selectionIsOpen({ month: "January", year: 2027 }, new Date("2027-01-01T03:00:00Z")) === false)
check("January opens in New York", selectionIsOpen({ month: "January", year: 2027 }, new Date("2027-01-01T06:00:00Z")) === true)
check("bad month name stays closed", selectionIsOpen({ month: "Smarch", year: 2026 }, NOW) === false)

// --- storage links
const HOST = "https://abc.supabase.co"
const pageUrl = `${HOST}/storage/v1/object/public/book-pages/001883d4-f45c-40fd-ac02-5eb957731c8f/page_1.png`
const illUrl = `${HOST}/storage/v1/object/public/book-illustrations/00ca1a0e-09a0-4b88-b4e6-86ec333b451c/illust_0.png`
check("page link parsed", JSON.stringify(storagePath(pageUrl)) === JSON.stringify({ bucket: "book-pages", path: "001883d4-f45c-40fd-ac02-5eb957731c8f/page_1.png" }))
check("illustration link parsed", storagePath(illUrl)?.bucket === "book-illustrations")
check("signed link parsed", storagePath(`${HOST}/storage/v1/object/sign/book-pages/a/page_2.png?token=x`)?.path === "a/page_2.png")
check("cover link is not ours to sign", storagePath(`${HOST}/storage/v1/object/public/book-covers/a.png`) === null)
check("site page image not ours to sign", storagePath(`${HOST}/storage/v1/object/public/page-images/a.png`) === null)
check("outside link ignored", storagePath("https://example.com/x.png") === null)
check("encoded path decoded", storagePath(`${HOST}/storage/v1/object/public/book-pages/a/page%201.png`)?.path === "a/page 1.png")

const text = `Once upon a time.\n![Illustration](${illUrl})\nThe end. ![Illustration](${HOST}/storage/v1/object/public/book-covers/c.png)`
check("finds the illustration in text", JSON.stringify(linksInText(text)) === JSON.stringify([illUrl]))
const swapped = swapLinksInText(text, (u) => (u === illUrl ? `${HOST}/signed/ill?token=1` : null))
check("illustration swapped", !!swapped?.includes(`![Illustration](${HOST}/signed/ill?token=1)`) && !swapped.includes(illUrl), swapped)
check("cover link left alone", !!swapped?.includes("book-covers/c.png"))
check("unsigned link removed, not left public", swapLinksInText(`![Illustration](${illUrl})`, () => null) === "![Illustration]()")
check("null text stays null", swapLinksInText(null, () => "x") === null)

console.log(`${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
