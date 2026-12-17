/**
 * Sample leaderboards, generated rather than stored.
 *
 * Lets the boards and the posting flow be built and shown to KD before the
 * game_scores table exists (docs/leaderboards-plan.md). Rows are deterministic
 * per game and period, so they hold still between reloads. Usernames are
 * invented and generic, never real customers.
 *
 * Scores "posted" in sample mode are kept in this browser only (localStorage)
 * and merged into the board, so the whole flow can be tried end to end.
 */

import type { Board, BoardEntry, BoardPeriod, GameSlug, PostResult, Run } from "./types"
import { BOARDS } from "./types"

const POSTS_KEY = "komet-arcade:sample-posts"
const NAME_KEY = "komet-arcade:sample-username"

function rng(seed: number) {
    let s = seed >>> 0
    return () => {
        s = (s + 0x6d2b79f5) >>> 0
        let t = s
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

const FIRST = ["Komet", "Gold", "Brick", "Cosmic", "Night", "Velvet", "Royal", "Neon", "Shadow", "Lucky", "Ace", "Orbit", "Crate", "Pearl", "Stack"]
const LAST = ["Rider", "Queen", "King", "Runner", "Dealer", "Fox", "Ghost", "Star", "Fan", "Reader", "Master", "Boss", "Kid", "Legend", "Wolf"]

interface Stored {
    game: GameSlug
    username: string
    run: Run
    postedAt: string
}

function storedPosts(): Stored[] {
    try {
        return JSON.parse(localStorage.getItem(POSTS_KEY) ?? "[]") as Stored[]
    } catch {
        return []
    }
}

function sampleRows(game: GameSlug, period: BoardPeriod): BoardEntry[] {
    const seed = [...`${game}:${period}`].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261)
    const r = rng(seed)
    const used = new Set<string>()
    const rows: BoardEntry[] = []
    const now = Date.now()
    const span = period === "week" ? 7 : 180
    for (let i = 0; i < 25; i++) {
        let name = ""
        do name = `${FIRST[Math.floor(r() * FIRST.length)]}${LAST[Math.floor(r() * LAST.length)]}${r() < 0.5 ? Math.floor(r() * 99) : ""}`
        while (used.has(name))
        used.add(name)
        const postedAt = new Date(now - r() * span * 86400000).toISOString()
        if (BOARDS[game].rankBy === "time") {
            const seconds = Math.round(150 + r() * r() * 900)
            rows.push({ rank: 0, username: name, score: Math.round(500 + r() * 250), seconds, moves: Math.round(90 + r() * 80), postedAt })
        } else {
            const top = game === "snaked-out" ? 60000 : 45000
            const score = Math.round((top * Math.pow(r(), 1.8) + 400) / 10) * 10
            rows.push({ rank: 0, username: name, score, seconds: Math.round(score / 40 + r() * 200), level: 1 + Math.floor(score / 4000), postedAt })
        }
    }
    return rows
}

function compare(game: GameSlug) {
    return BOARDS[game].rankBy === "time"
        ? (a: BoardEntry, b: BoardEntry) => a.seconds - b.seconds || (a.moves ?? 0) - (b.moves ?? 0)
        : (a: BoardEntry, b: BoardEntry) => b.score - a.score || a.seconds - b.seconds
}

export function sampleBoard(game: GameSlug, period: BoardPeriod, me: string | null, limit = 10): Board {
    const weekAgo = Date.now() - 7 * 86400000
    const mine = storedPosts()
        .filter((p) => p.game === game && (period === "all" || Date.parse(p.postedAt) >= weekAgo))
        .map<BoardEntry>((p) => ({
            rank: 0,
            username: p.username,
            score: p.run.score,
            seconds: p.run.seconds,
            moves: p.run.moves,
            level: p.run.level,
            postedAt: p.postedAt,
            mine: p.username === me,
        }))
    // One row per player: their best.
    const best = new Map<string, BoardEntry>()
    for (const e of [...sampleRows(game, period), ...mine].sort(compare(game))) if (!best.has(e.username)) best.set(e.username, e)
    const ranked = [...best.values()].map((e, i) => ({ ...e, rank: i + 1 }))
    const myBest = ranked.find((e) => e.mine)
    return {
        game,
        period,
        entries: ranked.slice(0, limit),
        myBest: myBest && myBest.rank > limit ? myBest : undefined,
        isSample: true,
    }
}

export function samplePost(run: Run, username: string): PostResult {
    const before = sampleBoard(run.game, "all", username, 1000).entries.find((e) => e.username === username)
    const posts = storedPosts()
    posts.push({ game: run.game, username, run, postedAt: new Date().toISOString() })
    localStorage.setItem(POSTS_KEY, JSON.stringify(posts.slice(-200)))
    const week = sampleBoard(run.game, "week", username, 1000).entries.find((e) => e.username === username)
    const time = BOARDS[run.game].rankBy === "time"
    const personalBest = !before || (time ? run.seconds < before.seconds : run.score > before.score)
    return { ok: true, rank: week?.rank, personalBest }
}

export const sampleUsername = {
    get: () => localStorage.getItem(NAME_KEY),
    set: (name: string) => localStorage.setItem(NAME_KEY, name),
}
