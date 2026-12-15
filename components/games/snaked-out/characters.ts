/**
 * Who is on the field in Kane's Snaked Out, and what eating them does.
 *
 * PROVISIONAL. The faces are cut from the client's concept art
 * (design/games/snaked-out/IMG_0356.png), and the role of each one is a guess
 * from that art: third-eye faces are Spirits (the Legend's Spirit has a third
 * eye), the ski-mask figure is Kane (as the Legend shows), the youngest-looking
 * faces are the 12 children, and the rest are people. When the client confirms
 * who is who, change the `role` here — nothing else needs to move.
 *
 * The crowned man the snake is eating in both mockups is left out: the snake's
 * jaw overlaps him in both images, so there is no clean cut of him yet.
 */

export type Role = "person" | "child" | "spirit" | "kane"

export interface Character {
    id: string
    role: Role
    image: string
}

const img = (id: string) => `/games/snaked-out/characters/${id}.png`

export const CHARACTERS: Character[] = [
    // Kane's 12 children
    ...["c00", "c03", "c04", "c07", "c09", "c11", "c15", "c16", "c17", "c18", "c22", "c23"].map(
        (id): Character => ({ id, role: "child", image: img(id) }),
    ),
    // People of Kane's World
    ...["p12", "p13", "p19", "p21", "p24"].map((id): Character => ({ id, role: "person", image: img(id) })),
    // Spirits
    ...["s01", "s02", "s05", "s06", "s08", "s10"].map((id): Character => ({ id, role: "spirit", image: img(id) })),
    { id: "kane", role: "kane", image: img("kane") },
]

/**
 * Rules per role. Also provisional — these are the defaults offered to the
 * client in the questions email, pending their answers.
 */
export const ROLE_RULES: Record<Role, { grow: number; points: number; glow: string }> = {
    // +1 length, as the Game Brief says.
    person: { grow: 1, points: 100, glow: "#f5b301" },
    // "Gain length (higher risk)": worth the most, but they vanish if you are slow.
    child: { grow: 2, points: 500, glow: "#e040fb" },
    // "Lose length".
    spirit: { grow: -2, points: 0, glow: "#2f9bff" },
    // "Lose a life" — handled by the engine, not by grow.
    kane: { grow: 0, points: 0, glow: "#ff2a2a" },
}
