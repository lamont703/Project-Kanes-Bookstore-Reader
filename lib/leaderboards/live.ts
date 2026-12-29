/**
 * Usernames and scores in Supabase. The tables and functions are defined in
 * arcade_usernames.sql and arcade_scores.sql; docs/games-wiring-plan.md has
 * the order they go live in. ./index.ts decides when these are used.
 */

import { createClient } from "@/lib/supabase/client"
import type { Board, BoardEntry, BoardPeriod, DrawCount, GameSlug, PostResult, Run } from "./types"

/** Draw 1 or 3 for Solitaire, null for the games with a single board. */
const drawFor = (game: GameSlug, draw?: DrawCount) => (game === "solitaire" ? (draw === 3 ? 3 : 1) : null)

async function myId(): Promise<string | null> {
    const { data } = await createClient().auth.getUser()
    return data.user?.id ?? null
}

export async function liveGetUsername(): Promise<string | null> {
    const id = await myId()
    if (!id) return null
    // By id, because an admin is allowed to read everyone's.
    const { data, error } = await createClient().from("arcade_players").select("username").eq("user_id", id).maybeSingle()
    if (error) throw new Error(error.message)
    return data?.username ?? null
}

/**
 * Asks the database for a site-made username (arcade_generated_usernames.sql):
 * the player's own if they already have one, otherwise a new one. Any failure,
 * including that update not having run yet, comes back as ok: false, and the
 * post box then asks the player to pick a name the way it always has.
 */
export async function liveEnsureUsername(): Promise<{ ok: true; username: string } | { ok: false }> {
    const { data, error } = await createClient().rpc("arcade_generate_username")
    if (error || typeof data !== "string" || !data) return { ok: false }
    return { ok: true, username: data }
}

export async function liveSetUsername(username: string): Promise<{ ok: boolean; error?: string }> {
    const id = await myId()
    if (!id) return { ok: false, error: "Sign in to choose a username." }
    const players = () => createClient().from("arcade_players")
    const changed = await players().update({ username }).eq("user_id", id).select("username")
    let error = changed.error
    // Nothing to change yet: this is their first username.
    if (!error && changed.data?.length === 0) error = (await players().insert({ user_id: id, username })).error
    if (!error) return { ok: true }
    if (error.code === "23505") return { ok: false, error: "That username is taken." }
    if (error.code === "23514") return { ok: false, error: "That username isn't allowed. Try another." }
    if (error.code === "42501") return { ok: false, error: "This account can't choose a username." }
    return { ok: false, error: "That didn't save. Try again." }
}

interface Row {
    rank: number
    username: string
    score: number
    seconds: number
    moves: number | null
    level: number | null
    posted_at: string
    mine: boolean
}

export async function liveBoard(game: GameSlug, period: BoardPeriod, draw?: DrawCount, limit = 10): Promise<Board> {
    const { data, error } = await createClient().rpc("arcade_leaderboard", {
        p_game: game,
        p_period: period,
        p_draw: drawFor(game, draw),
        p_limit: limit,
    })
    if (error) throw new Error(error.message)
    const rows = ((data ?? []) as Row[]).map<BoardEntry>((r) => ({
        rank: r.rank,
        username: r.username,
        score: r.score,
        seconds: r.seconds,
        moves: r.moves ?? undefined,
        level: r.level ?? undefined,
        postedAt: r.posted_at,
        mine: r.mine,
    }))
    return {
        game,
        period,
        drawCount: game === "solitaire" ? (draw ?? 1) : undefined,
        entries: rows.filter((r) => r.rank <= limit),
        myBest: rows.find((r) => r.mine && r.rank > limit),
        isSample: false,
    }
}

/** The messages arcade_post_score raises, in the player's words. */
const POST_ERRORS: Record<string, string> = {
    not_signed_in: "Sign in to post your score.",
    not_allowed: "This account can't post scores.",
    no_username: "Choose a username first.",
    score_not_possible: "That score couldn't be checked, so it wasn't posted.",
    too_many_posts: "That's a lot of posts. Try again in an hour.",
}

export async function livePostScore(run: Run): Promise<PostResult> {
    const { data, error } = await createClient().rpc("arcade_post_score", {
        p_game: run.game,
        p_score: run.score,
        p_seconds: Math.max(1, run.seconds),
        p_moves: run.moves ?? null,
        p_level: run.level ?? null,
        p_draw: drawFor(run.game, run.drawCount),
    })
    if (error) return { ok: false, error: POST_ERRORS[error.message] ?? "That didn't post. Try again." }
    const row = (data as { rank: number; personal_best: boolean }[] | null)?.[0]
    return { ok: true, rank: row?.rank, personalBest: row?.personal_best }
}
