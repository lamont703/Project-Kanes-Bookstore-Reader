/**
 * Interest groups: the names, tags and genre combining used by the site
 * (docs/interest-groups-plan.md). Safe on the client.
 *
 * GENRE_GROUP must say exactly what the lookup in public.interest_groups_desired()
 * says (migration 20261231000001). scripts/test-interest-groups.ts checks that.
 */

import { BOOK_CHARACTERS, type CharacterGroup } from "@/lib/characters"

/** Genres combined for grouping only; books keep their own genre (decided 2026-12-30). */
export const GENRE_GROUP: Record<string, string> = {
    "Self Help, Business & Money": "Self-Help",
    "Crime, Mystery, Thriller, Street Literature": "Crime",
    "Children & Young Readers": "Children",
    "Faith & Spirituality": "Spiritual",
    "Cooking, Food & Lifestyle": "Cooking",
}

export function genreGroupOf(genre: string): string {
    return GENRE_GROUP[genre] ?? genre
}

export function slugOf(name: string): string {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
}

export function genreTag(genre: string): string {
    return `interest-genre-${slugOf(genreGroupOf(genre))}`
}

/** The 8 crews (decided 2026-12-30), slug to name, in the order the plan lists them. */
export const CREWS: { slug: string; name: CharacterGroup }[] = [
    { slug: "3kg-syndicate", name: "3KG Syndicate" },
    { slug: "cozier-clan", name: "Cozier Clan" },
    { slug: "vietnamese-cartel", name: "Vietnamese Cartel" },
    { slug: "the-riders", name: "The Riders" },
    { slug: "independent", name: "Independent" },
    { slug: "kane", name: "Kane" },
    { slug: "kanes-consorts", name: "Kane's consorts" },
    { slug: "kanes-children", name: "Kane's children" },
]

const CREW_SLUG = new Map<string, string>(CREWS.map((c) => [c.name, c.slug]))

export function crewSlugOf(group: CharacterGroup): string {
    const slug = CREW_SLUG.get(group)
    if (!slug) throw new Error(`No crew slug for ${group}`)
    return slug
}

export function crewTag(crewSlug: string): string {
    return `interest-crew-${crewSlug}`
}

const CHARACTER_CREW = new Map(BOOK_CHARACTERS.map((c) => [c.slug, crewSlugOf(c.group)]))

/** The crew a character belongs to, or null for a slug that isn't a character. */
export function crewOfCharacter(characterSlug: string): string | null {
    return CHARACTER_CREW.get(characterSlug) ?? null
}

/** "interest-genre-self-help" -> "Self-Help (genre)", for tables. */
export function tagLabel(tag: string, genreNames: Iterable<string> = []): string {
    const crew = CREWS.find((c) => crewTag(c.slug) === tag)
    if (crew) return `${crew.name} (crew)`
    for (const g of genreNames) if (genreTag(g) === tag) return `${genreGroupOf(g)} (genre)`
    return tag
}
