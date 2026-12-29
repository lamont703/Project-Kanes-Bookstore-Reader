/**
 * Where the arcade gets its leaderboards and posts scores.
 *
 * Two switches, one per database update in docs/games-wiring-plan.md. Turn each
 * on only after its update has run. While off, that part uses generated sample
 * data (./sample.ts): boards show a "Sample data" banner, and usernames and
 * posts stay in this browser.
 */

import { liveBoard, liveEnsureUsername, liveGetUsername, livePostScore, liveSetUsername } from "./live"
import { sampleBoard, samplePost, sampleUsername } from "./sample"
import type { Board, BoardPeriod, DrawCount, GameSlug, PostResult, Run } from "./types"
import { usernameProblem } from "./types"

export * from "./types"

/** Turn on after arcade_usernames.sql has run. */
export const LIVE_USERNAMES: boolean = true
/** Turn off after arcade_scores.sql has run. Needs LIVE_USERNAMES. */
export const USING_SAMPLE_BOARDS: boolean = false

/** drawCount picks Solitaire's Draw 1 or Draw 3 board; other games ignore it. */
export async function getBoard(game: GameSlug, period: BoardPeriod, me: string | null, drawCount?: DrawCount): Promise<Board> {
    if (!USING_SAMPLE_BOARDS) return liveBoard(game, period, drawCount)
    return sampleBoard(game, period, me, 10, drawCount)
}

/** The signed-in player's username, or null if they have not chosen one yet. */
export async function getUsername(): Promise<string | null> {
    if (LIVE_USERNAMES) return liveGetUsername()
    return sampleUsername.get()
}

/**
 * A username the site makes for the player (KD, 2026-12-30), or theirs if they
 * already have one. ok: false means ask them to pick one instead: sample mode,
 * or the database update (arcade_generated_usernames.sql) has not run yet.
 */
export async function ensureUsername(): Promise<{ ok: true; username: string } | { ok: false }> {
    if (LIVE_USERNAMES) return liveEnsureUsername()
    return { ok: false }
}

/**
 * Chooses the username, or changes it (KD: players change it themselves).
 * A change shows on every board at once, past scores included.
 */
export async function setUsername(name: string): Promise<{ ok: boolean; error?: string }> {
    const problem = usernameProblem(name)
    if (problem) return { ok: false, error: problem }
    if (LIVE_USERNAMES) return liveSetUsername(name.trim())
    if (sampleUsername.taken(name.trim())) return { ok: false, error: "That username is taken." }
    sampleUsername.set(name.trim())
    return { ok: true }
}

export async function postScore(run: Run, username: string): Promise<PostResult> {
    if (!USING_SAMPLE_BOARDS) return livePostScore(run)
    return samplePost(run, username)
}

// ---------------------------------------------- a run kept across sign-in

const PENDING_KEY = "komet-arcade:pending-run"

/**
 * Signing in leaves the game page, so the run that prompted it is kept here
 * and offered again on return. Kept for 30 minutes, in this tab only.
 */
export const pendingRun = {
    save(run: Run) {
        sessionStorage.setItem(PENDING_KEY, JSON.stringify({ run, at: Date.now() }))
    },
    take(game: GameSlug): Run | null {
        try {
            const raw = sessionStorage.getItem(PENDING_KEY)
            if (!raw) return null
            const { run, at } = JSON.parse(raw) as { run: Run; at: number }
            if (run.game !== game || Date.now() - at > 30 * 60 * 1000) return null
            return run
        } catch {
            return null
        }
    },
    clear() {
        sessionStorage.removeItem(PENDING_KEY)
    },
}
