"use client"

/**
 * Keeping the arcade's leaderboards clean: hide scores, rename or remove
 * players, and edit the words a username can't use.
 */

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { Ban, Eye, EyeOff, Loader2, Pencil, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"
import { BOARDS, BOARD_TIME_ZONE, formatClock, usernameProblem, type GameSlug } from "@/lib/leaderboards"
import {
    ADMIN_LIST_LIMIT,
    addBlockedName,
    listBlockedNames,
    listPlayers,
    listScores,
    plainName,
    removeBlockedName,
    removePlayer,
    renamePlayer,
    setScoreHidden,
    type AdminPlayer,
    type AdminScore,
    type BlockedName,
    type ScoreOrder,
} from "@/lib/leaderboards/admin"

const GAMES = Object.values(BOARDS)

const when = (iso: string) =>
    new Date(iso).toLocaleString("en-US", { timeZone: BOARD_TIME_ZONE, month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })

const message = (e: unknown) => (e as { message?: string })?.message || "Something went wrong. Try again."

/** Loads a list again whenever `load` changes, ignoring answers that arrive late. */
function useList<T>(load: () => Promise<T[]>) {
    const [rows, setRows] = useState<T[] | null>(null)
    const [error, setError] = useState<string | null>(null)
    const latest = useRef(0)
    const reload = useCallback(async () => {
        const request = ++latest.current
        try {
            const next = await load()
            if (request !== latest.current) return
            setRows(next)
            setError(null)
        } catch (e) {
            if (request === latest.current) setError(message(e))
        }
    }, [load])
    useEffect(() => {
        // A short wait, so typing in a search box doesn't send a request per key.
        const id = setTimeout(reload, 200)
        return () => clearTimeout(id)
    }, [reload])
    return { rows, error, reload }
}

function ListState({ rows, error, reload, empty }: { rows: unknown[] | null; error: string | null; reload: () => void; empty: string }) {
    if (error)
        return (
            <p role="alert" className="p-8 text-center text-sm text-muted-foreground">
                This list didn&apos;t load: {error}{" "}
                <button type="button" onClick={reload} className="text-primary underline-offset-2 hover:underline">
                    Try again
                </button>
            </p>
        )
    if (!rows)
        return (
            <p className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Loading
            </p>
        )
    if (rows.length === 0) return <p className="p-8 text-center text-sm text-muted-foreground">{empty}</p>
    if (rows.length === ADMIN_LIST_LIMIT)
        return <p className="border-t border-border p-3 text-center text-xs text-muted-foreground">Showing the first {ADMIN_LIST_LIMIT}. Search to find others.</p>
    return null
}

// ---------------------------------------------------------------- scores

function ScoresTab() {
    const [game, setGame] = useState<GameSlug | "all">("all")
    const [order, setOrder] = useState<ScoreOrder>("newest")
    const [search, setSearch] = useState("")
    const [hiddenOnly, setHiddenOnly] = useState(false)
    const [busy, setBusy] = useState<number | null>(null)
    const load = useCallback(() => listScores({ game, order, search, hiddenOnly }), [game, order, search, hiddenOnly])
    const list = useList<AdminScore>(load)

    const toggle = async (s: AdminScore) => {
        setBusy(s.id)
        try {
            await setScoreHidden(s.id, !s.hidden)
            toast.success(s.hidden ? "Score is back on the leaderboard." : "Score hidden from the leaderboard.")
            await list.reload()
        } catch (e) {
            toast.error(message(e))
        }
        setBusy(null)
    }

    return (
        <Card className="gap-0 overflow-hidden p-0">
            <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
                <Select
                    value={game}
                    onValueChange={(v) => {
                        setGame(v as GameSlug | "all")
                        if (v === "all") setOrder("newest")
                    }}
                >
                    <SelectTrigger className="w-48" aria-label="Game">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">All games</SelectItem>
                        {GAMES.map((g) => (
                            <SelectItem key={g.slug} value={g.slug}>{g.title}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <Select value={order} onValueChange={(v) => setOrder(v as ScoreOrder)} disabled={game === "all"}>
                    <SelectTrigger className="w-40" aria-label="Order">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="newest">Newest first</SelectItem>
                        <SelectItem value="best">Best first</SelectItem>
                    </SelectContent>
                </Select>
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search username" aria-label="Search username" className="w-full sm:w-56" />
                <div className="flex items-center gap-2">
                    <Switch id="hidden-only" checked={hiddenOnly} onCheckedChange={setHiddenOnly} />
                    <Label htmlFor="hidden-only">Hidden only</Label>
                </div>
            </div>
            {!list.error && list.rows && list.rows.length > 0 && (
                <ul className="divide-y divide-border">
                    {list.rows.map((s) => (
                        <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
                            <div className={cn("min-w-0 flex-1 basis-56", s.hidden && "opacity-50")}>
                                <p className="truncate font-medium">
                                    {s.arcade_players.username}
                                    {s.hidden && <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wide">Hidden</span>}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                    {BOARDS[s.game].title}
                                    {s.draw_count ? ` · Draw ${s.draw_count}` : ""} · {when(s.created_at)} ET
                                </p>
                            </div>
                            <div className={cn("text-right tabular-nums", s.hidden && "opacity-50")}>
                                <p className="font-medium">{s.game === "solitaire" ? formatClock(s.seconds) : s.score.toLocaleString()}</p>
                                <p className="text-xs text-muted-foreground">
                                    {s.game === "solitaire" ? `${s.moves} moves` : `Level ${s.level} · ${formatClock(s.seconds)} played`}
                                </p>
                            </div>
                            <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => toggle(s)} aria-label={`${s.hidden ? "Show" : "Hide"} ${s.arcade_players.username}'s score`}>
                                {busy === s.id ? <Loader2 className="animate-spin" /> : s.hidden ? <Eye /> : <EyeOff />}
                                {s.hidden ? "Show" : "Hide"}
                            </Button>
                        </li>
                    ))}
                </ul>
            )}
            <ListState {...list} empty={search || hiddenOnly || game !== "all" ? "No scores match." : "No scores have been posted yet."} />
        </Card>
    )
}

// --------------------------------------------------------------- players

function PlayersTab() {
    const [search, setSearch] = useState("")
    const load = useCallback(() => listPlayers(search), [search])
    const list = useList<AdminPlayer>(load)
    const [renaming, setRenaming] = useState<AdminPlayer | null>(null)
    const [removing, setRemoving] = useState<AdminPlayer | null>(null)
    const [draft, setDraft] = useState("")
    const [error, setError] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)

    const rename = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!renaming) return
        const next = draft.trim()
        const problem = usernameProblem(next)
        if (problem) return setError(problem)
        setBusy(true)
        try {
            const failed = await renamePlayer(renaming.user_id, next)
            if (failed) setError(failed)
            else {
                toast.success(`${renaming.username} is now ${next}.`)
                setRenaming(null)
                await list.reload()
            }
        } catch (err) {
            setError(message(err))
        }
        setBusy(false)
    }

    const remove = async () => {
        if (!removing) return
        setBusy(true)
        try {
            await removePlayer(removing.user_id)
            toast.success(`${removing.username} and their scores were removed.`)
            setRemoving(null)
            await list.reload()
        } catch (err) {
            toast.error(message(err))
        }
        setBusy(false)
    }

    const posted = (p: AdminPlayer) => p.game_scores[0]?.count ?? 0
    const scoreWord = (n: number) => `${n.toLocaleString()} ${n === 1 ? "score" : "scores"}`

    return (
        <Card className="gap-0 overflow-hidden p-0">
            <div className="border-b border-border p-4">
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search username" aria-label="Search username" className="w-full sm:w-72" />
            </div>
            {!list.error && list.rows && list.rows.length > 0 && (
                <ul className="divide-y divide-border">
                    {list.rows.map((p) => (
                        <li key={p.user_id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
                            <div className="min-w-0 flex-1 basis-56">
                                <p className="truncate font-medium">{p.username}</p>
                                <p className="truncate text-xs text-muted-foreground">
                                    {p.users?.email ? `${p.users.email} · ` : ""}
                                    {scoreWord(posted(p))} · since {when(p.created_at)} ET
                                </p>
                            </div>
                            <div className="flex gap-2">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    aria-label={`Rename ${p.username}`}
                                    onClick={() => {
                                        setDraft(p.username)
                                        setError(null)
                                        setRenaming(p)
                                    }}
                                >
                                    <Pencil /> Rename
                                </Button>
                                <Button variant="outline" size="sm" aria-label={`Remove ${p.username}`} onClick={() => setRemoving(p)}>
                                    <Trash2 /> Remove
                                </Button>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
            <ListState {...list} empty={search ? "No players match." : "Nobody has chosen a username yet."} />

            <Dialog open={!!renaming} onOpenChange={(open) => !open && !busy && setRenaming(null)}>
                <DialogContent>
                    <form onSubmit={rename} className="space-y-4">
                        <DialogHeader>
                            <DialogTitle>Rename {renaming?.username}</DialogTitle>
                            <DialogDescription>Their scores stay and show the new name. They can still change it again themselves.</DialogDescription>
                        </DialogHeader>
                        <div className="space-y-2">
                            <Label htmlFor="rename-player">New username</Label>
                            <Input
                                id="rename-player"
                                value={draft}
                                onChange={(e) => {
                                    setDraft(e.target.value)
                                    setError(null)
                                }}
                                maxLength={20}
                                autoComplete="off"
                                spellCheck={false}
                            />
                            {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setRenaming(null)} disabled={busy}>Cancel</Button>
                            <Button type="submit" disabled={busy || !draft.trim() || draft.trim() === renaming?.username}>{busy ? "Saving..." : "Rename"}</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <Dialog open={!!removing} onOpenChange={(open) => !open && !busy && setRemoving(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Remove {removing?.username}?</DialogTitle>
                        <DialogDescription>
                            This permanently deletes the username and {removing ? scoreWord(posted(removing)) : ""}. Their store account, orders and
                            membership stay, and they can choose a new username. To keep someone off the boards, ban them on the{" "}
                            <Link href="/admin/users" className="text-primary underline-offset-2 hover:underline">Users page</Link>.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setRemoving(null)} disabled={busy}>Cancel</Button>
                        <Button variant="destructive" onClick={remove} disabled={busy}>{busy ? "Removing..." : "Remove"}</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </Card>
    )
}

// --------------------------------------------------------- blocked words

function BlockedTab() {
    const list = useList<BlockedName>(listBlockedNames)
    const [draft, setDraft] = useState("")
    const [wholeName, setWholeName] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)

    const add = async (e: React.FormEvent) => {
        e.preventDefault()
        const word = plainName(draft)
        if (word.length < 3 || word.length > 20) return setError("Use a word of 3 to 20 letters.")
        setBusy(true)
        try {
            const failed = await addBlockedName({ word, whole_name: wholeName })
            if (failed) setError(failed)
            else {
                toast.success(`"${word}" is blocked.`)
                setDraft("")
                await list.reload()
            }
        } catch (err) {
            setError(message(err))
        }
        setBusy(false)
    }

    const remove = async (word: string) => {
        setBusy(true)
        try {
            await removeBlockedName(word)
            toast.success(`"${word}" is allowed again.`)
            await list.reload()
        } catch (err) {
            toast.error(message(err))
        }
        setBusy(false)
    }

    return (
        <Card className="gap-0 overflow-hidden p-0">
            <form onSubmit={add} className="space-y-3 border-b border-border p-4">
                <div className="flex flex-wrap items-center gap-3">
                    <Input
                        value={draft}
                        onChange={(e) => {
                            setDraft(e.target.value)
                            setError(null)
                        }}
                        placeholder="Word to block"
                        aria-label="Word to block"
                        autoComplete="off"
                        className="w-full sm:w-56"
                    />
                    <div className="flex items-center gap-2">
                        <Switch id="whole-name" checked={wholeName} onCheckedChange={setWholeName} />
                        <Label htmlFor="whole-name">Only when it&apos;s the whole name</Label>
                    </div>
                    <Button type="submit" disabled={busy || !draft.trim()}>
                        <Ban /> Block
                    </Button>
                </div>
                <p role={error ? "alert" : undefined} className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")}>
                    {error ??
                        "Number swaps like sh1t are caught too. Otherwise the word is blocked anywhere in a name, so short words can catch innocent ones. Names already taken aren't changed: rename those under Players."}
                </p>
            </form>
            {!list.error && list.rows && list.rows.length > 0 && (
                <ul className="flex flex-wrap gap-2 p-4">
                    {list.rows.map((b) => (
                        <li key={b.word} className="flex items-center gap-1 rounded-full border border-border bg-muted/30 py-1 pl-3 pr-1 text-sm">
                            {b.word}
                            {b.whole_name && <span className="text-xs text-muted-foreground">(whole name)</span>}
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => remove(b.word)}
                                aria-label={`Allow ${b.word}`}
                                className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                            >
                                <Trash2 className="size-3.5" />
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            <ListState {...list} empty="No words are blocked." />
        </Card>
    )
}

export function AdminGamesContent() {
    return (
        <div className="mx-auto max-w-5xl space-y-6">
            <header>
                <h1 className="font-display text-4xl uppercase tracking-wide">Games</h1>
                <p className="text-sm text-muted-foreground">Keep the Komet Arcade leaderboards fair and family-friendly.</p>
            </header>
            <Tabs defaultValue="scores" className="space-y-4">
                <TabsList>
                    <TabsTrigger value="scores">Scores</TabsTrigger>
                    <TabsTrigger value="players">Players</TabsTrigger>
                    <TabsTrigger value="blocked">Blocked words</TabsTrigger>
                </TabsList>
                <TabsContent value="scores"><ScoresTab /></TabsContent>
                <TabsContent value="players"><PlayersTab /></TabsContent>
                <TabsContent value="blocked"><BlockedTab /></TabsContent>
            </Tabs>
        </div>
    )
}
