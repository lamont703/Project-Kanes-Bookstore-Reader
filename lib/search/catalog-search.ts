/**
 * The shop's search box, shared by Browse (app/browse/page.tsx) and the search
 * log (app/api/search-log), so both count results exactly the same way.
 *
 * What a shopper types goes into a PostgREST filter. Before this file it went
 * in raw: a comma or a bracket broke the filter and the page quietly showed
 * "no results", and % or _ acted as wildcards. Now:
 *   - spaces are collapsed and the text is capped at 100 characters;
 *   - % _ and \ are escaped, so they match themselves;
 *   - the value is double-quoted inside or=(…), so commas and brackets are
 *     plain text;
 *   - * (which PostgREST turns into %) becomes _, a single-character match,
 *     the nearest thing to searching for it literally.
 * Plain text, no syntax: what you type is what is matched, anywhere in the
 * title (books and merch) or the author (books).
 *
 * See docs/site-search-report-plan.md.
 */

export const MAX_TERM_LENGTH = 100

/** The text that is searched for: trimmed, inner spaces collapsed, capped. Case is left alone (ilike ignores it). */
export function cleanQuery(raw: string | null | undefined): string {
    return (raw ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_TERM_LENGTH)
}

/** The term as the search log stores it: cleaned and lower-cased. */
export function normalizeTerm(raw: string | null | undefined): string {
    return cleanQuery(raw).toLowerCase()
}

/**
 * True when a search looks like personal details: an email address, or a
 * phone or card number (7 or more digits, allowing spaces, dots, dashes,
 * brackets and + between them). Such searches are never saved, only counted.
 */
export function looksPersonal(term: string): boolean {
    if (term.includes("@")) return true
    const joined = term.replace(/(?<=\d)[\s().+-]+(?=\d)/g, "")
    return /\d{7,}/.test(joined)
}

/** An ilike pattern that matches the text anywhere, with no wildcards of the shopper's own. */
export function containsPattern(query: string): string {
    const literal = query.replace(/[\\%_]/g, (c) => `\\${c}`).replace(/\*/g, "_")
    return `%${literal}%`
}

/** A value quoted for PostgREST's or=(…) syntax: inside double quotes, \ and " are escaped. */
function quoted(value: string): string {
    return `"${value.replace(/[\\"]/g, (c) => `\\${c}`)}"`
}

/** The or=(…) filter for a book search: title or author contains the text. */
export function bookSearchFilter(query: string): string {
    const v = quoted(containsPattern(query))
    return `title.ilike.${v},author.ilike.${v}`
}

export type SearchStatus = "Found" | "Merch only" | "Other genre" | "Not carried"

/** How the report labels one saved search (docs/site-search-report-plan.md, section 2). */
export function statusOf(r: { results: number; merch_matches: number; carried: boolean; genre: string | null }): SearchStatus {
    if (r.results > 0) return "Found"
    if (r.merch_matches > 0) return "Merch only"
    if (r.carried && r.genre) return "Other genre"
    return "Not carried"
}
