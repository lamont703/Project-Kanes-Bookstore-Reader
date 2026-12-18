/**
 * Where the arcade gets its leaderboards and posts scores.
 *
 * Today: generated sample boards (./sample.ts), flagged with isSample so the
 * boards show a "Sample data" banner, and posts that stay in this browser.
 * When the game_scores table and the post-score Edge Function from
 * docs/leaderboards-plan.md exist, only the bodies of these functions change.
 * The screens keep calling the same four.
 */

import { sampleBoard, samplePost, sampleUsername } from "./sample"
import type { Board, BoardPeriod, DrawCount, GameSlug, PostResult, Run } from "./types"
import { usernameProblem } from "./types"

export * from "./types"

/** False once the boards read real scores. */
export const USING_SAMPLE_BOARDS = true

/** drawCount picks Solitaire's Draw 1 or Draw 3 board; other games ignore it. */
export async function getBoard(game: GameSlug, period: BoardPeriod, me: string | null, drawCount?: DrawCount): Promise<Board> {
    return sampleBoard(game, period, me, 10, drawCount)
}

/** The signed-in player's username, or null if they have not chosen one yet. */
export async function getUsername(): Promise<string | null> {
    return sampleUsername.get()
}

/**
 * Chooses the username, or changes it (KD: players change it themselves).
 * A change shows on every board at once, past scores included.
 */
export async function setUsername(name: string): Promise<{ ok: boolean; error?: string }> {
    const problem = usernameProblem(name)
    if (problem) return { ok: false, error: problem }
    if (sampleUsername.taken(name.trim())) return { ok: false, error: "That username is taken." }
    sampleUsername.set(name.trim())
    return { ok: true }
}

export async function postScore(run: Run, username: string): Promise<PostResult> {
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
