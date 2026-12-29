/**
 * Who is on the field in Kane's Snaked Out, and what eating them does.
 *
 * Rules from KD (December 2026):
 * - Every regular human grows the snake.
 * - Kane's 12 children are the spiritual characters: six grow the snake and
 *   six shrink it.
 * - Kane (the black ski mask with gold teeth) costs a life.
 *
 * Names and art come from the shared character map, lib/characters.ts. The
 * round tiles in public/games/snaked-out/faces/ are cut from those faces.
 */

import { BOOK_CHARACTERS } from "@/lib/characters"

export type Role = "person" | "grow" | "shrink" | "kane"

export interface Character {
    id: string
    name: string
    role: Role
    image: string
}

/** Children who make the snake longer. */
const GROW = ["ballion", "tutuk", "lipzunik", "remiz", "mevel", "axleen"]
/** Children who make the snake shorter. */
const SHRINK = ["surelis", "zam", "dinlo", "kada", "sunnet", "yvoniz"]

function roleOf(slug: string, world: string): Role | null {
    if (slug === "kane") return "kane"
    if (GROW.includes(slug)) return "grow"
    if (SHRINK.includes(slug)) return "shrink"
    // Kane's consorts are not part of this game.
    return world === "streets" ? "person" : null
}

export const CHARACTERS: Character[] = BOOK_CHARACTERS.flatMap((c) => {
    const role = roleOf(c.slug, c.world)
    return role ? [{ id: c.slug, name: c.name, role, image: `/games/snaked-out/faces/${c.slug}.webp` }] : []
})

/**
 * Rules per role. Starting numbers from KD, to be tuned after testing.
 * `grow` is segments added (negative removes); shrinking never goes below
 * the minimum length, so it can't cost a life on its own.
 */
export const ROLE_RULES: Record<Role, { grow: number; points: number; glow: string; label: string }> = {
    person: { grow: 1, points: 100, glow: "#f5b301", label: "Human" },
    grow: { grow: 3, points: 250, glow: "#3dff7a", label: "Growing child" },
    shrink: { grow: -3, points: 0, glow: "#2f9bff", label: "Shrinking child" },
    kane: { grow: 0, points: 0, glow: "#ff2a2a", label: "Kane" },
}
