/**
 * Komet Arcade leaderboards: one public board per game.
 *
 * Anyone can play. Posting a score needs an account and a username, and the
 * username is the only thing about a player the boards ever show (KD's rule:
 * docs/leaderboards-plan.md). Never fall back to users.display_name: for
 * accounts that never set one it holds the email address.
 */

export type GameSlug = "snaked-out" | "solitaire" | "keys-to-bricks"

export type BoardPeriod = "week" | "month" | "all"

/** KD, 2026-12-17: weekly, monthly and all-time boards. */
export const BOARD_PERIODS: { id: BoardPeriod; label: string }[] = [
    { id: "week", label: "This week" },
    { id: "month", label: "This month" },
    { id: "all", label: "All time" },
]

/** The boards' clock: Eastern time, the same as Insights. */
export const BOARD_TIME_ZONE = "America/New_York"

/**
 * When the current board started, in ms since the epoch: Monday 00:00 Eastern
 * for the week, the 1st at 00:00 Eastern for the month, 0 for all time.
 * The database does the same with date_trunc(... at time zone 'America/New_York').
 */
export function periodStart(period: BoardPeriod, now = Date.now()): number {
    if (period === "all") return 0
    const t = eastern(now)
    const day = period === "week" ? t.day - t.sinceMonday : 1
    const midnight = Date.UTC(t.year, t.month - 1, day)
    // Undo the Eastern offset in force at that midnight, which may differ from
    // today's when daylight saving time changed in between.
    const guess = midnight - eastern(now).offset
    return midnight - eastern(guess).offset
}

/** Eastern wall-clock date at an instant, and how far Eastern is from UTC then. */
function eastern(ms: number) {
    const parts = Object.fromEntries(
        new Intl.DateTimeFormat("en-US", {
            timeZone: BOARD_TIME_ZONE,
            hourCycle: "h23",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            weekday: "short",
        })
            .formatToParts(new Date(ms))
            .map((p) => [p.type, p.value]),
    )
    const wall = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second)
    return {
        year: +parts.year,
        month: +parts.month,
        day: +parts.day,
        sinceMonday: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(parts.weekday),
        offset: wall - Math.floor(ms / 1000) * 1000,
    }
}

export const PERIOD_PHRASE: Record<BoardPeriod, string> = { week: "this week", month: "this month", all: "all time" }

/** Solitaire keeps a board for each draw (KD: Draw 3 is harder). */
export type DrawCount = 1 | 3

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
    /** Solitaire only: draw 1 or draw 3. Each has its own board. */
    drawCount?: DrawCount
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
    /** Solitaire only: which draw's board this is. */
    drawCount?: DrawCount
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
