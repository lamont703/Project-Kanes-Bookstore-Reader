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
 * scores table exists (docs/games-wiring-plan.md).
 */

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Trophy } from "lucide-react"

import { cn } from "@/lib/utils"
import { useAuth } from "@/context/auth-context"
import { useViewAs } from "@/context/view-as-context"
import { useViewAsGuard } from "@/hooks/use-view-as-guard"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
    BOARD_PERIODS,
    BOARDS,
    PERIOD_PHRASE,
    ensureUsername,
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
    type DrawCount,
    type GameSlug,
    type PostResult,
    type Run,
} from "@/lib/leaderboards"

/** Tells every board on the page to reload after a post; detail is the Run. */
const POSTED_EVENT = "komet-arcade:posted"
/** Tells every board and post box the username changed; detail is the name. */
const RENAMED_EVENT = "komet-arcade:renamed"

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
        getUsername()
            .catch(() => null)
            .then((n) => live && setName(n))
        return () => {
            live = false
        }
    }, [user, isReady])
    React.useEffect(() => {
        const onRename = (e: Event) => setName((e as CustomEvent<string>).detail)
        window.addEventListener(RENAMED_EVENT, onRename)
        return () => window.removeEventListener(RENAMED_EVENT, onRename)
    }, [])
    return { signedIn: !!user, ready: isReady && name !== undefined, name: name ?? null, setName }
}

function describe(run: Run) {
    return BOARDS[run.game].rankBy === "time"
        ? `${formatClock(run.seconds)}${run.moves ? ` · ${run.moves} moves` : ""}`
        : `${run.score.toLocaleString()} points`
}

/** "Draw 3" for a Solitaire run, which has a board of its own. */
const drawLabel = (run: Run) => (run.game === "solitaire" ? `Draw ${run.drawCount === 3 ? 3 : 1}` : "")

// -------------------------------------------------------------- posting

/**
 * Sits on a game-over (or win) screen. Small, plain and readable on any of the
 * three games' backdrops.
 */
export function PostScore({ run, className }: { run: Run; className?: string }) {
    const pathname = usePathname()
    const { signedIn, ready, name, setName } = useUsername()
    const blockedByViewAs = useViewAsGuard()
    const [draft, setDraft] = React.useState("")
    const [busy, setBusy] = React.useState(false)
    const [error, setError] = React.useState<string | null>(null)
    const [result, setResult] = React.useState<PostResult | null>(null)
    // No username yet: the site gives them one unless they ask to pick their own.
    const [picking, setPicking] = React.useState(false)

    // A new run gets a fresh box.
    const key = `${run.game}:${run.score}:${run.seconds}:${run.moves ?? ""}`
    React.useEffect(() => {
        setResult(null)
        setError(null)
    }, [key])

    const post = async (username: string) => {
        if (blockedByViewAs("Posting scores is")) return
        setBusy(true)
        setError(null)
        const res = await postScore(run, username)
        setBusy(false)
        if (!res.ok) return setError(res.error ?? "That didn't post. Try again.")
        pendingRun.clear()
        setResult(res)
        window.dispatchEvent(new CustomEvent<Run>(POSTED_EVENT, { detail: run }))
    }

    // KD: the site makes the username. If it can't (sample mode, or the
    // database update hasn't run), fall back to asking for one, as before.
    const postWithGivenName = async () => {
        if (blockedByViewAs("Posting scores is")) return
        setBusy(true)
        setError(null)
        const given = await ensureUsername()
        setBusy(false)
        if (!given.ok) return setPicking(true)
        setName(given.username)
        window.dispatchEvent(new CustomEvent<string>(RENAMED_EVENT, { detail: given.username }))
        await post(given.username)
    }

    const chooseAndPost = async (e: React.FormEvent) => {
        e.preventDefault()
        if (blockedByViewAs("Choosing a username is")) return
        const problem = usernameProblem(draft)
        if (problem) return setError(problem)
        setBusy(true)
        const res = await setUsername(draft)
        setBusy(false)
        if (!res.ok) return setError(res.error ?? "That username can't be used.")
        setName(draft.trim())
        window.dispatchEvent(new CustomEvent<string>(RENAMED_EVENT, { detail: draft.trim() }))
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
                    {drawLabel(run) ? ` · ${drawLabel(run)}` : ""}
                    {result.personalBest ? " · new personal best" : ""}
                </p>
                {name && <p className="mt-1 text-[10px] text-zinc-400">as {name} · change it under the board</p>}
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

    if (!name && !picking) {
        return (
            <div className={box}>
                <button
                    type="button"
                    disabled={busy}
                    onClick={postWithGivenName}
                    className="rounded-md bg-amber-400 px-3 py-1.5 font-semibold text-black hover:bg-amber-300 disabled:opacity-50"
                >
                    {busy ? "Posting…" : "Post to leaderboard"}
                </button>
                <p className={cn("mt-1.5 text-[10px]", error ? "text-red-400" : "text-zinc-400")}>
                    {error ?? "We'll give you a username. Change it any time."}{" "}
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => setPicking(true)}
                        className="underline decoration-zinc-500 underline-offset-2 hover:text-zinc-200"
                    >
                        Pick my own
                    </button>
                </p>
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

/** The signed-in player's name under the board, and the form to change it. */
function YourUsername({ name, setName }: { name: string; setName: (n: string) => void }) {
    const blockedByViewAs = useViewAsGuard()
    const [editing, setEditing] = React.useState(false)
    const [draft, setDraft] = React.useState(name)
    const [busy, setBusy] = React.useState(false)
    const [error, setError] = React.useState<string | null>(null)

    const save = async (e: React.FormEvent) => {
        e.preventDefault()
        const next = draft.trim()
        if (next === name) return setEditing(false)
        if (blockedByViewAs("Changing the username is")) return
        const problem = usernameProblem(next)
        if (problem) return setError(problem)
        setBusy(true)
        const res = await setUsername(next)
        setBusy(false)
        if (!res.ok) return setError(res.error ?? "That username can't be used.")
        setName(next)
        setEditing(false)
        window.dispatchEvent(new CustomEvent<string>(RENAMED_EVENT, { detail: next }))
    }

    if (!editing) {
        return (
            <p className="mt-4 text-center text-xs text-zinc-400">
                You post as <span className="text-zinc-200">{name}</span> ·{" "}
                <button
                    type="button"
                    onClick={() => {
                        setDraft(name)
                        setError(null)
                        setEditing(true)
                    }}
                    className="text-amber-300 underline-offset-2 hover:underline"
                >
                    Change username
                </button>
            </p>
        )
    }

    return (
        <form onSubmit={save} className="mx-auto mt-4 max-w-xs text-center text-xs">
            <label htmlFor="arcade-rename" className="block text-zinc-300">
                New username
            </label>
            <div className="mt-2 flex gap-1.5">
                <input
                    id="arcade-rename"
                    value={draft}
                    onChange={(e) => {
                        setDraft(e.target.value)
                        setError(null)
                    }}
                    maxLength={20}
                    autoComplete="off"
                    spellCheck={false}
                    autoFocus
                    onKeyDown={(e) => {
                        e.stopPropagation()
                        if (e.key === "Escape") setEditing(false)
                    }}
                    className="min-w-0 flex-1 rounded-md border border-white/25 bg-black/70 px-2 py-1.5 text-zinc-100 focus:border-amber-300 focus:outline-none"
                />
                <button
                    type="submit"
                    disabled={busy}
                    className="rounded-md bg-amber-400 px-3 py-1.5 font-semibold text-black hover:bg-amber-300 disabled:opacity-50"
                >
                    Save
                </button>
                <button type="button" onClick={() => setEditing(false)} className="rounded-md px-2 py-1.5 text-zinc-300 hover:text-white">
                    Cancel
                </button>
            </div>
            <p className={cn("mt-1.5 text-[10px]", error ? "text-red-400" : "text-zinc-400")}>
                {error ?? "Your scores move to the new name, on every board."}
            </p>
        </form>
    )
}

/** Choose or change the username away from a game: the dashboard's Settings tab. */
export function ArcadeUsername() {
    const { viewingAs } = useViewAs()
    const { ready, name, setName } = useUsername()
    const [draft, setDraft] = React.useState("")
    const [busy, setBusy] = React.useState(false)
    const [message, setMessage] = React.useState<{ text: string; error: boolean } | null>(null)
    React.useEffect(() => setDraft(name ?? ""), [name])

    const save = async (e: React.FormEvent) => {
        e.preventDefault()
        const next = draft.trim()
        if (next === name) return
        const problem = usernameProblem(next)
        if (problem) return setMessage({ text: problem, error: true })
        setBusy(true)
        const res = await setUsername(next)
        setBusy(false)
        if (!res.ok) return setMessage({ text: res.error ?? "That username can't be used.", error: true })
        setName(next)
        setMessage({ text: "Username saved.", error: false })
        window.dispatchEvent(new CustomEvent<string>(RENAMED_EVENT, { detail: next }))
    }

    // The name read here belongs to the signed-in admin, not the member on screen.
    if (viewingAs) return <p className="text-sm text-muted-foreground">Usernames are hidden while viewing as a member.</p>

    return (
        <form onSubmit={save} className="space-y-2">
            <label htmlFor="settings-username" className="text-sm font-medium">
                Username
            </label>
            <div className="flex max-w-md gap-2">
                <Input
                    id="settings-username"
                    value={draft}
                    onChange={(e) => {
                        setDraft(e.target.value)
                        setMessage(null)
                    }}
                    disabled={!ready || busy}
                    maxLength={20}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="KometFan"
                />
                <Button type="submit" disabled={!ready || busy || !draft.trim() || draft.trim() === name}>
                    {name ? "Change" : "Save"}
                </Button>
            </div>
            <p role="status" className={cn("text-xs", message?.error ? "text-destructive" : "text-muted-foreground")}>
                {message?.text ??
                    (name
                        ? "Shown on the game leaderboards instead of your name. Letters, numbers and _ only."
                        : "Shown on the game leaderboards instead of your name. Leave it and we'll give you one when you post your first score.")}
            </p>
        </form>
    )
}

function Tabs<T extends string | number>({
    label,
    options,
    value,
    onChange,
}: {
    label: string
    options: { id: T; label: string }[]
    value: T
    onChange: (v: T) => void
}) {
    return (
        <div role="tablist" aria-label={label} className="flex rounded-full border border-white/15 p-0.5 text-xs">
            {options.map((o) => (
                <button
                    key={o.id}
                    type="button"
                    role="tab"
                    aria-selected={value === o.id}
                    onClick={() => onChange(o.id)}
                    className={cn(
                        "whitespace-nowrap rounded-full px-3 py-1 transition-colors",
                        value === o.id ? "bg-amber-400 font-semibold text-black" : "text-zinc-300 hover:text-white",
                    )}
                >
                    {o.label}
                </button>
            ))}
        </div>
    )
}

const DRAWS: { id: DrawCount; label: string }[] = [
    { id: 1, label: "Draw 1" },
    { id: 3, label: "Draw 3" },
]

export function Leaderboard({ game, className }: { game: GameSlug; className?: string }) {
    const pathname = usePathname()
    const time = BOARDS[game].rankBy === "time"
    const solitaire = game === "solitaire"
    const { signedIn, ready, name, setName } = useUsername()
    const [period, setPeriod] = React.useState<BoardPeriod>("week")
    const [draw, setDraw] = React.useState<DrawCount>(1)
    const [board, setBoard] = React.useState<Board | null>(null)
    const [failed, setFailed] = React.useState(false)
    const [pending, setPending] = React.useState<Run | null>(null)

    const latest = React.useRef(0)
    // The username is read fresh each time: a post may have just chosen it.
    const load = React.useCallback(async () => {
        const mine = ++latest.current
        try {
            const me = signedIn ? await getUsername() : null
            const next = await getBoard(game, period, me, solitaire ? draw : undefined)
            // A slower answer for a tab the player has already left.
            if (mine !== latest.current) return
            setBoard(next)
            setFailed(false)
        } catch {
            if (mine === latest.current) setFailed(true)
        }
    }, [game, period, draw, solitaire, signedIn])

    React.useEffect(() => {
        if (ready) load()
    }, [ready, load])

    // After a post, show the board it went to (a Draw 3 win shows Draw 3).
    React.useEffect(() => {
        const onPosted = (e: Event) => {
            const run = (e as CustomEvent<Run>).detail
            if (solitaire && run?.game === "solitaire" && (run.drawCount === 3 ? 3 : 1) !== draw) setDraw(run.drawCount === 3 ? 3 : 1)
            else load()
        }
        window.addEventListener(POSTED_EVENT, onPosted)
        window.addEventListener(RENAMED_EVENT, load)
        return () => {
            window.removeEventListener(POSTED_EVENT, onPosted)
            window.removeEventListener(RENAMED_EVENT, load)
        }
    }, [load, solitaire, draw])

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
                <Tabs label="Period" options={BOARD_PERIODS} value={period} onChange={setPeriod} />
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-zinc-400">
                    {time ? "Fastest wins. Fewest moves breaks a tie." : "Highest scores."} One entry per player: their best.
                    {period === "week" && " Starts fresh every Monday at midnight Eastern."}
                    {period === "month" && " Starts fresh on the 1st at midnight Eastern."}
                </p>
                {solitaire && <Tabs label="Draw" options={DRAWS} value={draw} onChange={setDraw} />}
            </div>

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

            {failed ? (
                <p className="mt-6 text-center text-sm text-zinc-400" role="status">
                    The leaderboard didn&apos;t load.{" "}
                    <button type="button" onClick={load} className="text-amber-300 underline-offset-2 hover:underline">
                        Try again
                    </button>
                </p>
            ) : !board ? (
                <ol className="mt-3 space-y-1" aria-hidden="true">
                    {Array.from({ length: 10 }, (_, i) => (
                        <li key={i} className="h-8 animate-pulse rounded-md bg-white/[0.04]" />
                    ))}
                </ol>
            ) : board.entries.length === 0 ? (
                <p className="mt-6 text-center text-sm text-zinc-400">
                    No scores yet{period === "all" ? "" : ` ${PERIOD_PHRASE[period]}`}. Be the first.
                </p>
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

            {ready && signedIn && name && <YourUsername name={name} setName={setName} />}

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
