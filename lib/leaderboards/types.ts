/**
 * Komet Arcade leaderboards: one public board per game.
 *
 * Anyone can play. Posting a score needs an account and a username, and the
 * username is the only thing about a player the boards ever show (KD's rule:
 * docs/leaderboards-plan.md). Never fall back to users.display_name: for
 * accounts that never set one it holds the email address.
 */

export type GameSlug = "snaked-out" | "solitaire" | "keys-to-bricks"

export type BoardPeriod = "week" | "all"

export const BOARD_PERIODS: { id: BoardPeriod; label: string }[] = [
    { id: "week", label: "This week" },
    { id: "all", label: "All time" },
]

/** How a game ranks its players. */
export interface BoardConfig {
    slug: GameSlug
    title: string
    /** "points": highest score first. "time": fastest win first, then fewest moves. */
    rankBy: "points" | "time"
}

export const BOARDS: Record<GameSlug, BoardConfig> = {
    "snaked-out": { slug: "snaked-out", title: "Kane's Snaked Out", rankBy: "points" },
    solitaire: { slug: "solitaire", title: "Kane's Solitaire", rankBy: "time" },
    "keys-to-bricks": { slug: "keys-to-bricks", title: "Kane's Keys to Bricks", rankBy: "points" },
}

/** What a game hands over when a run ends. */
export interface Run {
    game: GameSlug
    /** Points. Solitaire sends its points too, but ranks by time. */
    score: number
    /** Length of the run in seconds; for Solitaire, the winning time. */
    seconds: number
    /** Solitaire: moves taken. Keys to Bricks: lines cleared. */
    moves?: number
    /** Keys to Bricks and Snaked Out: level reached. */
    level?: number
    /** Solitaire only: draw 1 or draw 3. */
    drawCount?: 1 | 3
}

export interface BoardEntry {
    rank: number
    username: string
    score: number
    seconds: number
    moves?: number
    level?: number
    /** ISO date the score was posted. */
    postedAt: string
    /** True for the signed-in player's own row. */
    mine?: boolean
}

export interface Board {
    game: GameSlug
    period: BoardPeriod
    entries: BoardEntry[]
    /** The player's best entry when it is outside the rows shown. */
    myBest?: BoardEntry
    /** True while the rows are generated samples. Drives the banner. */
    isSample: boolean
}

export interface PostResult {
    ok: boolean
    /** Where the run landed on this week's board. */
    rank?: number
    /** True when it beat the player's previous best. */
    personalBest?: boolean
    error?: string
}

/** 3 to 20 letters, digits or underscores. No "@", so an email can never be one. */
export const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,20}$/

export function usernameProblem(name: string): string | null {
    const n = name.trim()
    if (n.length < 3) return "At least 3 characters."
    if (n.length > 20) return "No more than 20 characters."
    if (!USERNAME_PATTERN.test(n)) return "Letters, numbers and _ only."
    return null
}

export function formatClock(seconds: number) {
    const m = Math.floor(seconds / 60)
    const s = Math.floor(seconds % 60)
    return `${m}:${String(s).padStart(2, "0")}`
}
