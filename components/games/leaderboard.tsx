"use client"

/**
 * The arcade's public leaderboards: the board under each game, and the
 * "post your score" box on each game-over screen.
 *
 * Anyone can play; posting needs an account and a username, and only the
 * username is ever shown. Signing in leaves the page, so the run is kept
 * (pendingRun) and offered again when the player comes back.
 *
 * Data comes from lib/leaderboards, which serves sample boards until the
 * scores table exists (docs/leaderboards-plan.md).
 */

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Trophy } from "lucide-react"

import { cn } from "@/lib/utils"
import { useAuth } from "@/context/auth-context"
import {
    BOARD_PERIODS,
    BOARDS,
    formatClock,
    getBoard,
    getUsername,
    pendingRun,
    postScore,
    setUsername,
    usernameProblem,
    type Board,
    type BoardEntry,
    type BoardPeriod,
    type GameSlug,
    type PostResult,
    type Run,
} from "@/lib/leaderboards"

/** Tells every board on the page to reload after a post. */
const POSTED_EVENT = "komet-arcade:posted"

/** The player's username, loaded once they are signed in. */
function useUsername() {
    const { user, isReady } = useAuth()
    const [name, setName] = React.useState<string | null | undefined>(undefined)
    React.useEffect(() => {
        if (!isReady) return
        if (!user) {
            setName(null)
            return
        }
        let live = true
        getUsername().then((n) => live && setName(n))
        return () => {
            live = false
        }
    }, [user, isReady])
    return { signedIn: !!user, ready: isReady && name !== undefined, name: name ?? null, setName }
}

function describe(run: Run) {
    return BOARDS[run.game].rankBy === "time"
        ? `${formatClock(run.seconds)}${run.moves ? ` · ${run.moves} moves` : ""}`
        : `${run.score.toLocaleString()} points`
}

// -------------------------------------------------------------- posting

/**
 * Sits on a game-over (or win) screen. Small, plain and readable on any of the
 * three games' backdrops.
 */
export function PostScore({ run, className }: { run: Run; className?: string }) {
    const pathname = usePathname()
    const { signedIn, ready, name, setName } = useUsername()
    const [draft, setDraft] = React.useState("")
    const [busy, setBusy] = React.useState(false)
    const [error, setError] = React.useState<string | null>(null)
    const [result, setResult] = React.useState<PostResult | null>(null)

    // A new run gets a fresh box.
    const key = `${run.game}:${run.score}:${run.seconds}:${run.moves ?? ""}`
    React.useEffect(() => {
        setResult(null)
        setError(null)
    }, [key])

    const post = async (username: string) => {
        setBusy(true)
        setError(null)
        const res = await postScore(run, username)
        setBusy(false)
        if (!res.ok) return setError(res.error ?? "That didn't post. Try again.")
        pendingRun.clear()
        setResult(res)
        window.dispatchEvent(new Event(POSTED_EVENT))
    }

    const chooseAndPost = async (e: React.FormEvent) => {
        e.preventDefault()
        const problem = usernameProblem(draft)
        if (problem) return setError(problem)
        setBusy(true)
        const res = await setUsername(draft)
        setBusy(false)
        if (!res.ok) return setError(res.error ?? "That username can't be used.")
        setName(draft.trim())
        await post(draft.trim())
    }

    const box = cn("w-full max-w-[17rem] rounded-lg border border-white/20 bg-black/60 p-3 text-center font-sans text-xs text-zinc-100", className)

    if (!ready) return <div className={cn(box, "h-[4.5rem] animate-pulse")} aria-hidden="true" />

    if (result) {
        return (
            <div className={box} role="status">
                <p className="font-semibold text-amber-300">Posted to the leaderboard!</p>
                <p className="mt-1 text-zinc-300">
                    {result.rank ? `#${result.rank} this week` : "On the board"}
                    {result.personalBest ? " · new personal best" : ""}
                </p>
            </div>
        )
    }

    if (!signedIn) {
        return (
            <div className={box}>
                <p className="text-zinc-300">Want {describe(run)} on the leaderboard?</p>
                <Link
                    href={`/login?redirect=${encodeURIComponent(pathname)}`}
                    onClick={() => pendingRun.save(run)}
                    className="mt-2 inline-block rounded-md bg-amber-400 px-3 py-1.5 font-semibold text-black hover:bg-amber-300"
                >
                    Sign in to post your score
                </Link>
                <p className="mt-1.5 text-[10px] text-zinc-400">Or create a free account. Only your username is shown.</p>
            </div>
        )
    }

    if (!name) {
        return (
            <form className={box} onSubmit={chooseAndPost}>
                <label htmlFor="arcade-username" className="block text-zinc-300">
                    Pick a username for the leaderboard
                </label>
                <div className="mt-2 flex gap-1.5">
                    <input
                        id="arcade-username"
                        value={draft}
                        onChange={(e) => {
                            setDraft(e.target.value)
                            setError(null)
                        }}
                        maxLength={20}
                        autoComplete="off"
                        spellCheck={false}
                        placeholder="KometFan"
                        // Keys pressed here must not steer the game underneath.
                        onKeyDown={(e) => e.stopPropagation()}
                        className="min-w-0 flex-1 rounded-md border border-white/25 bg-black/70 px-2 py-1.5 text-zinc-100 placeholder:text-zinc-500 focus:border-amber-300 focus:outline-none"
                    />
                    <button
                        type="submit"
                        disabled={busy}
                        className="rounded-md bg-amber-400 px-3 py-1.5 font-semibold text-black hover:bg-amber-300 disabled:opacity-50"
                    >
                        Post
                    </button>
                </div>
                <p className={cn("mt-1.5 text-[10px]", error ? "text-red-400" : "text-zinc-400")}>
                    {error ?? "Shown publicly. Letters, numbers and _ only."}
                </p>
            </form>
        )
    }

    return (
        <div className={box}>
            <button
                type="button"
                disabled={busy}
                onClick={() => post(name)}
                className="rounded-md bg-amber-400 px-3 py-1.5 font-semibold text-black hover:bg-amber-300 disabled:opacity-50"
            >
                {busy ? "Posting…" : "Post to leaderboard"}
            </button>
            <p className={cn("mt-1.5 text-[10px]", error ? "text-red-400" : "text-zinc-400")}>{error ?? `as ${name}`}</p>
        </div>
    )
}

// ---------------------------------------------------------------- board

function Row({ entry, time }: { entry: BoardEntry; time: boolean }) {
    const medal = ["text-amber-300", "text-zinc-300", "text-orange-400"][entry.rank - 1]
    return (
        <li
            className={cn(
                "grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-2 rounded-md px-2 py-1.5",
                entry.mine ? "bg-amber-400/15 ring-1 ring-amber-400/60" : "odd:bg-white/[0.03]",
            )}
        >
            <span className={cn("font-mono text-sm tabular-nums", medal ?? "text-zinc-500")}>{entry.rank}</span>
            <span className="truncate text-sm text-zinc-100">
                {entry.username}
                {entry.mine && <span className="ml-1.5 text-[10px] uppercase tracking-wide text-amber-300">You</span>}
            </span>
            <span className="text-right font-mono text-sm tabular-nums text-zinc-100">
                {time ? formatClock(entry.seconds) : entry.score.toLocaleString()}
                <span className="ml-2 hidden text-xs text-zinc-500 sm:inline">
                    {time ? `${entry.moves ?? "–"} moves` : entry.level ? `lvl ${entry.level}` : ""}
                </span>
            </span>
        </li>
    )
}

export function Leaderboard({ game, className }: { game: GameSlug; className?: string }) {
    const pathname = usePathname()
    const time = BOARDS[game].rankBy === "time"
    const { signedIn, ready } = useUsername()
    const [period, setPeriod] = React.useState<BoardPeriod>("week")
    const [board, setBoard] = React.useState<Board | null>(null)
    const [pending, setPending] = React.useState<Run | null>(null)

    // The username is read fresh each time: a post may have just chosen it.
    const load = React.useCallback(async () => {
        const me = signedIn ? await getUsername() : null
        setBoard(await getBoard(game, period, me))
    }, [game, period, signedIn])

    React.useEffect(() => {
        if (ready) load()
    }, [ready, load])

    React.useEffect(() => {
        window.addEventListener(POSTED_EVENT, load)
        return () => window.removeEventListener(POSTED_EVENT, load)
    }, [load])

    // Back from signing in with a run still to post.
    React.useEffect(() => {
        if (ready && signedIn) setPending(pendingRun.take(game))
    }, [ready, signedIn, game])

    return (
        <section
            aria-labelledby={`${game}-board`}
            className={cn("mx-auto w-full max-w-xl rounded-2xl border border-white/10 bg-black/50 p-4 sm:p-5", className)}
        >
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id={`${game}-board`} className="flex items-center gap-2 font-display text-2xl uppercase tracking-wider text-zinc-100">
                    <Trophy className="size-5 text-amber-300" aria-hidden="true" />
                    Leaderboard
                </h2>
                <div role="tablist" aria-label="Period" className="flex rounded-full border border-white/15 p-0.5 text-xs">
                    {BOARD_PERIODS.map((p) => (
                        <button
                            key={p.id}
                            type="button"
                            role="tab"
                            aria-selected={period === p.id}
                            onClick={() => setPeriod(p.id)}
                            className={cn(
                                "rounded-full px-3 py-1 transition-colors",
                                period === p.id ? "bg-amber-400 font-semibold text-black" : "text-zinc-300 hover:text-white",
                            )}
                        >
                            {p.label}
                        </button>
                    ))}
                </div>
            </div>
            <p className="mt-1 text-xs text-zinc-400">
                {time ? "Fastest wins. Fewest moves breaks a tie." : "Highest scores."} One entry per player: their best.
            </p>

            {board?.isSample && (
                <p className="mt-3 rounded-md border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
                    Sample data. These players are made up, and scores you post stay in this browser until the leaderboard goes live.
                </p>
            )}

            {pending && (
                <div className="mt-3 flex flex-col items-center gap-2 rounded-md border border-white/10 p-3 text-center text-sm text-zinc-200">
                    <p>Welcome back. Your last game is ready to post.</p>
                    <PostScore run={pending} />
                </div>
            )}

            {!board ? (
                <ol className="mt-3 space-y-1" aria-hidden="true">
                    {Array.from({ length: 10 }, (_, i) => (
                        <li key={i} className="h-8 animate-pulse rounded-md bg-white/[0.04]" />
                    ))}
                </ol>
            ) : board.entries.length === 0 ? (
                <p className="mt-6 text-center text-sm text-zinc-400">No scores yet {period === "week" ? "this week" : ""}. Be the first.</p>
            ) : (
                <ol className="mt-3 space-y-1">
                    {board.entries.map((e) => (
                        <Row key={e.username} entry={e} time={time} />
                    ))}
                    {board.myBest && (
                        <>
                            <li aria-hidden="true" className="text-center text-zinc-600">⋯</li>
                            <Row entry={board.myBest} time={time} />
                        </>
                    )}
                </ol>
            )}

            {ready && !signedIn && (
                <p className="mt-4 text-center text-xs text-zinc-400">
                    Anyone can play.{" "}
                    <Link href={`/login?redirect=${encodeURIComponent(pathname)}`} className="text-amber-300 underline-offset-2 hover:underline">
                        Sign in
                    </Link>{" "}
                    to post your scores. Only your username is shown.
                </p>
            )}
        </section>
    )
}
