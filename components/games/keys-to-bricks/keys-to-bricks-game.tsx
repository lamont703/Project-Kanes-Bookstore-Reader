"use client"

/**
 * Kane's Keys to Bricks — the playable game.
 *
 * Rules live in ./engine.ts. This file draws the field, runs the clock and
 * turns input into engine calls. The look follows the client's art in
 * design/games/block-puzzle: black brick wall, KD's diamond frame around the
 * field, and the pearl mask on black and gold marble on every block. The web
 * versions are built by scripts/build-game-art.mjs.
 */

import * as React from "react"
import Image from "next/image"
import { ArrowDown, ArrowLeft, ArrowRight, ChevronsDown, Pause, Play, RotateCw, Volume2, VolumeX } from "lucide-react"

import { cn } from "@/lib/utils"
import { GameStage, useGameStage } from "../game-stage"
import { PostScore } from "../leaderboard"
import {
    HEIGHT,
    PIECES,
    VISIBLE_FROM,
    WIDTH,
    ghostY,
    hardDrop,
    holdPiece,
    newGame,
    rotate,
    shift,
    softDrop,
    start,
    tick,
    togglePause,
    type GameState,
    type Phase,
    type PieceName,
} from "./engine"

const HIGH_SCORE_KEY = "keys-to-bricks:high-score"
const MUTE_KEY = "keys-to-bricks:muted"
const TILE = "/games/keys-to-bricks/brick.webp"
/** Thickness of the diamond frame in cells. The frame image is drawn to this. */
const FRAME = 0.5

const BRICK_WALL: React.CSSProperties = {
    backgroundColor: "#0c0c0d",
    backgroundImage: [
        "linear-gradient(rgba(255,255,255,0.035) 2px, transparent 2px)",
        "linear-gradient(90deg, rgba(255,255,255,0.03) 2px, transparent 2px)",
        "radial-gradient(ellipse at 50% 0%, rgba(255,190,60,0.12), transparent 60%)",
    ].join(","),
    backgroundSize: "64px 32px, 64px 64px, 100% 100%",
    backgroundPosition: "0 0, 32px 0, 0 0",
}

// ------------------------------------------------------------------ sound

type Sfx = GameState["events"][number]

function useSound(muted: boolean) {
    const ctxRef = React.useRef<AudioContext | null>(null)
    return React.useCallback(
        (event: Sfx, lines = 0) => {
            if (muted) return
            const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
            if (!Ctor) return
            ctxRef.current ??= new Ctor()
            const ctx = ctxRef.current
            if (ctx.state === "suspended") void ctx.resume()
            const notes: Partial<Record<Sfx, [number, number][]>> = {
                move: [[220, 0.025]],
                rotate: [[440, 0.03]],
                lock: [[150, 0.05]],
                harddrop: [[110, 0.08]],
                hold: [[520, 0.04], [390, 0.04]],
                clear: lines >= 4 ? [[523, 0.07], [659, 0.07], [784, 0.07], [1047, 0.18]] : [[660, 0.06], [880, 0.09]],
                levelup: [[784, 0.08], [988, 0.08], [1175, 0.16]],
                gameover: [[392, 0.18], [330, 0.18], [262, 0.18], [196, 0.4]],
            }
            let t = ctx.currentTime
            for (const [freq, dur] of notes[event] ?? []) {
                const osc = ctx.createOscillator()
                const gain = ctx.createGain()
                osc.type = "square"
                osc.frequency.value = freq
                gain.gain.setValueAtTime(0.05, t)
                gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
                osc.connect(gain).connect(ctx.destination)
                osc.start(t)
                osc.stop(t + dur)
                t += dur
            }
        },
        [muted],
    )
}

// ----------------------------------------------------------------- panels

interface Hud {
    phase: Phase
    score: number
    highScore: number
    lines: number
    level: number
    queue: PieceName[]
    hold: PieceName | null
}

function GoldPanel({ title, className, children }: { title?: string; className?: string; children: React.ReactNode }) {
    return (
        <div
            className={cn(
                "rounded-lg border-2 border-[#d4a537] bg-black/80 p-2 shadow-[0_0_14px_rgba(212,165,55,0.35),inset_0_0_10px_rgba(212,165,55,0.15)]",
                className,
            )}
        >
            {title && <div className="mb-1 text-center text-[10px] font-bold uppercase tracking-[0.2em] text-[#e9c46a] sm:text-xs">{title}</div>}
            {children}
        </div>
    )
}

/** A piece drawn small, for Hold and Next. */
function PiecePreview({ name, size = 16 }: { name: PieceName | null; size?: number }) {
    if (!name) return <div style={{ height: size * 3 }} />
    const { cells } = PIECES[name]
    const minX = Math.min(...cells.map(([x]) => x))
    const minY = Math.min(...cells.map(([, y]) => y))
    const w = Math.max(...cells.map(([x]) => x)) - minX + 1
    const h = Math.max(...cells.map(([, y]) => y)) - minY + 1
    return (
        <div className="flex items-center justify-center" style={{ height: size * Math.max(3, h) }}>
            <div className="relative" style={{ width: w * size, height: h * size }} aria-label={`${name}-block`}>
                {cells.map(([x, y]) => (
                    <Image
                        key={`${x},${y}`}
                        src={TILE}
                        alt=""
                        width={size}
                        height={size}
                        className="absolute"
                        style={{ left: (x - minX) * size, top: (y - minY) * size }}
                    />
                ))}
            </div>
        </div>
    )
}

function Stat({ label, value }: { label: string; value: number | string }) {
    return (
        <div className="text-center">
            <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#e9c46a] sm:text-xs">{label}</div>
            <div className="font-mono text-base text-zinc-100 sm:text-lg">{value}</div>
        </div>
    )
}

// ------------------------------------------------------------------ game

export function KeysToBricksGame() {
    const stateRef = React.useRef<GameState>(newGame(0))
    const canvasRef = React.useRef<HTMLCanvasElement>(null)
    const fieldRef = React.useRef<HTMLDivElement>(null)
    const [hud, setHud] = React.useState<Hud>({ phase: "title", score: 0, highScore: 0, lines: 0, level: 1, queue: [], hold: null })
    const [muted, setMuted] = React.useState(false)
    const play = useSound(muted)
    const playRef = React.useRef(play)
    playRef.current = play
    const flashRef = React.useRef(0)

    React.useEffect(() => {
        const saved = Number(localStorage.getItem(HIGH_SCORE_KEY)) || 0
        stateRef.current.highScore = saved
        setHud((h) => ({ ...h, highScore: saved }))
        setMuted(localStorage.getItem(MUTE_KEY) === "1")
    }, [])

    const sync = React.useCallback(() => {
        const s = stateRef.current
        for (const e of s.events) playRef.current(e, s.lastClear.length)
        if (s.events.includes("clear")) flashRef.current = performance.now()
        if (s.events.includes("gameover")) localStorage.setItem(HIGH_SCORE_KEY, String(s.highScore))
        s.events = []
        setHud((h) =>
            h.phase === s.phase && h.score === s.score && h.highScore === s.highScore && h.lines === s.lines &&
            h.level === s.level && h.hold === s.hold && h.queue.join() === s.queue.join()
                ? h
                : { phase: s.phase, score: s.score, highScore: s.highScore, lines: s.lines, level: s.level, queue: [...s.queue], hold: s.hold },
        )
    }, [])

    const act = React.useCallback(
        (fn: (s: GameState) => unknown) => {
            fn(stateRef.current)
            sync()
        },
        [sync],
    )

    // Full screen on phones while playing; leaving it pauses the game.
    const stage = useGameStage({
        onLeave: () => {
            if (stateRef.current.phase === "playing") act(togglePause)
        },
    })
    const enterStage = stage.enter

    // When the current run began, for the leaderboard.
    const startedAt = React.useRef(0)
    const begin = React.useCallback(() => {
        startedAt.current = Date.now()
        stateRef.current = start(stateRef.current)
        sync()
        enterStage()
    }, [sync, enterStage])

    /** The Pause / Resume buttons. Resuming goes back to full screen. */
    const togglePlay = () => {
        const resuming = stateRef.current.phase === "paused"
        act(togglePause)
        if (resuming) enterStage()
    }

    // ---- the loop
    React.useEffect(() => {
        const canvas = canvasRef.current!
        const field = fieldRef.current!
        const g = canvas.getContext("2d")!
        const tile = new window.Image()
        tile.src = TILE
        let cell = 28

        const resize = () => {
            const dpr = window.devicePixelRatio || 1
            // The space less the diamond frame on each side. Whole-pixel cells,
            // and the frame hugs the canvas, so the bottom row always sits on the
            // frame instead of above a leftover strip.
            cell = Math.max(12, Math.floor(Math.min(field.clientWidth / (WIDTH + FRAME * 2), field.clientHeight / (HEIGHT + FRAME * 2))))
            const w = cell * WIDTH
            const h = cell * HEIGHT
            canvas.style.width = `${w}px`
            canvas.style.height = `${h}px`
            canvas.parentElement!.style.margin = `${cell * FRAME}px`
            canvas.width = Math.round(w * dpr)
            canvas.height = Math.round(h * dpr)
            g.setTransform(dpr, 0, 0, dpr, 0, 0)
        }
        resize()
        const observer = new ResizeObserver(resize)
        observer.observe(field)

        const block = (x: number, y: number, alpha = 1) => {
            g.globalAlpha = alpha
            if (tile.complete && tile.naturalWidth) g.drawImage(tile, x * cell, y * cell, cell, cell)
            else {
                g.fillStyle = "#d4a537"
                g.fillRect(x * cell + 1, y * cell + 1, cell - 2, cell - 2)
            }
            g.globalAlpha = 1
        }

        let raf = 0
        let last = performance.now()
        const frame = (now: number) => {
            const s = stateRef.current
            const dt = Math.min(now - last, 100)
            last = now
            tick(s, dt)
            if (s.events.length) sync()

            g.clearRect(0, 0, cell * WIDTH, cell * HEIGHT)
            // Faint grid, so the player can line pieces up.
            g.strokeStyle = "rgba(212,165,55,0.07)"
            g.lineWidth = 1
            for (let x = 1; x < WIDTH; x++) {
                g.beginPath()
                g.moveTo(x * cell + 0.5, 0)
                g.lineTo(x * cell + 0.5, HEIGHT * cell)
                g.stroke()
            }
            for (let y = 1; y < HEIGHT; y++) {
                g.beginPath()
                g.moveTo(0, y * cell + 0.5)
                g.lineTo(WIDTH * cell, y * cell + 0.5)
                g.stroke()
            }

            if (s.phase !== "title") {
                for (let y = VISIBLE_FROM; y < s.board.length; y++) {
                    for (let x = 0; x < WIDTH; x++) if (s.board[y][x]) block(x, y - VISIBLE_FROM, s.phase === "gameover" ? 0.45 : 1)
                }
                const a = s.active
                if (a && s.phase !== "gameover") {
                    const gy = ghostY(s)
                    if (gy !== null && gy !== a.y) {
                        g.strokeStyle = "rgba(233,196,106,0.75)"
                        g.lineWidth = 2
                        for (const [cx, cy] of a.cells) {
                            const y = gy + cy - VISIBLE_FROM
                            if (y >= 0) g.strokeRect((a.x + cx) * cell + 2, y * cell + 2, cell - 4, cell - 4)
                        }
                    }
                    for (const [cx, cy] of a.cells) {
                        const y = a.y + cy - VISIBLE_FROM
                        if (y >= 0) block(a.x + cx, y)
                    }
                }
            }

            // A gold flash when lines clear.
            const since = now - flashRef.current
            if (since < 220) {
                g.fillStyle = `rgba(255,214,102,${0.35 * (1 - since / 220)})`
                g.fillRect(0, 0, cell * WIDTH, cell * HEIGHT)
            }

            raf = requestAnimationFrame(frame)
        }
        raf = requestAnimationFrame(frame)
        return () => {
            cancelAnimationFrame(raf)
            observer.disconnect()
            localStorage.setItem(HIGH_SCORE_KEY, String(stateRef.current.highScore))
        }
    }, [sync])

    // ---- keyboard, with auto-repeat for held movement keys
    React.useEffect(() => {
        const repeat = new Map<string, { timeout: ReturnType<typeof setTimeout>; interval?: ReturnType<typeof setInterval> }>()
        const stopRepeat = (key: string) => {
            const r = repeat.get(key)
            if (r) {
                clearTimeout(r.timeout)
                if (r.interval) clearInterval(r.interval)
                repeat.delete(key)
            }
        }
        const startRepeat = (key: string, fn: () => void, delay: number, every: number) => {
            fn()
            const timeout = setTimeout(() => {
                const entry = repeat.get(key)
                if (entry) entry.interval = setInterval(fn, every)
            }, delay)
            repeat.set(key, { timeout })
        }

        const onDown = (e: KeyboardEvent) => {
            if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select")) return
            const s = stateRef.current
            const playing = s.phase === "playing"
            const k = e.key
            if ((k === "Enter" || k === " ") && (s.phase === "title" || s.phase === "gameover")) {
                e.preventDefault()
                begin()
                return
            }
            if ((k === "p" || k === "P" || k === "Escape") && (playing || s.phase === "paused")) {
                act(togglePause)
                return
            }
            if (!playing) return
            if (["ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp", " "].includes(k)) e.preventDefault()
            if (e.repeat) return // our own repeat handles held keys
            if (k === "ArrowLeft" || k === "a" || k === "A") startRepeat(k, () => act((st) => shift(st, -1)), 160, 50)
            else if (k === "ArrowRight" || k === "d" || k === "D") startRepeat(k, () => act((st) => shift(st, 1)), 160, 50)
            else if (k === "ArrowDown" || k === "s" || k === "S") startRepeat(k, () => act(softDrop), 0, 40)
            else if (k === "ArrowUp" || k === "x" || k === "X" || k === "w" || k === "W") act((st) => rotate(st, 1))
            else if (k === "z" || k === "Z") act((st) => rotate(st, -1))
            else if (k === " ") act(hardDrop)
            else if (k === "c" || k === "C" || k === "Shift") act(holdPiece)
        }
        const onUp = (e: KeyboardEvent) => stopRepeat(e.key)
        const onBlur = () => [...repeat.keys()].forEach(stopRepeat)
        window.addEventListener("keydown", onDown)
        window.addEventListener("keyup", onUp)
        window.addEventListener("blur", onBlur)
        return () => {
            onBlur()
            window.removeEventListener("keydown", onDown)
            window.removeEventListener("keyup", onUp)
            window.removeEventListener("blur", onBlur)
        }
    }, [act, begin])

    // Pause when the tab is hidden.
    React.useEffect(() => {
        const onHide = () => {
            if (document.hidden && stateRef.current.phase === "playing") act(togglePause)
        }
        document.addEventListener("visibilitychange", onHide)
        return () => document.removeEventListener("visibilitychange", onHide)
    }, [act])

    const toggleMute = () =>
        setMuted((m) => {
            localStorage.setItem(MUTE_KEY, m ? "0" : "1")
            return !m
        })

    const active = hud.phase === "playing" || hud.phase === "paused"

    const immersive = stage.immersive

    return (
        <GameStage stage={stage} title="Kane's Keys to Bricks" background="radial-gradient(ellipse at top, #2b2108 0%, #050505 65%)">
        <div className="mx-auto max-w-3xl">
            <div className="rounded-2xl border-2 border-[#d4a537]/70 p-3 shadow-[0_0_30px_rgba(212,165,55,0.25)] sm:p-5" style={BRICK_WALL}>
                {/* Phones: one compact bar above the field. Side columns would
                    squeeze the field to a sliver at this width. */}
                <div className="mb-3 grid grid-cols-[auto_1fr_auto] items-stretch gap-2 sm:hidden">
                    <GoldPanel title="Hold" className="w-16 p-1">
                        <PiecePreview name={hud.hold} size={12} />
                    </GoldPanel>
                    <GoldPanel className="grid grid-cols-3 items-center p-1">
                        <Stat label="Score" value={hud.score} />
                        <Stat label="Lines" value={hud.lines} />
                        <Stat label="Level" value={hud.level} />
                    </GoldPanel>
                    <GoldPanel title="Next" className="w-16 p-1">
                        <PiecePreview name={hud.queue[0] ?? null} size={12} />
                    </GoldPanel>
                </div>

                <div className="grid grid-cols-1 items-start gap-2 sm:grid-cols-[minmax(64px,110px)_minmax(0,1fr)_minmax(64px,110px)] sm:gap-4">
                    {/* Left: hold + stats */}
                    <div className="hidden flex-col gap-2 sm:flex sm:gap-3">
                        <GoldPanel title="Hold">
                            <PiecePreview name={hud.hold} size={18} />
                        </GoldPanel>
                        <GoldPanel className="space-y-2">
                            <Stat label="Score" value={hud.score} />
                            <Stat label="Lines" value={hud.lines} />
                            <Stat label="Level" value={hud.level} />
                            <Stat label="Best" value={hud.highScore} />
                        </GoldPanel>
                    </div>

                    {/* Field */}
                    <div
                        ref={fieldRef}
                        // On a phone the field is sized by the screen's height too, so
                        // it and the touch controls fit without scrolling mid-game.
                        className={cn(
                            "mx-auto flex aspect-[1/2] w-full items-start justify-center",
                            // Full screen there is no site header above, so the field can be taller.
                            immersive
                                ? "max-w-[min(340px,calc((100dvh-290px)/2))] sm:max-w-[min(340px,calc((100dvh-190px)/2))]"
                                : "max-w-[min(340px,calc((100svh-300px)/2))] sm:max-w-[min(340px,calc((100svh-240px)/2))]",
                        )}
                    >
                    {/* This box is exactly the canvas; the frame lies around it, in
                        the margin that resize() leaves. */}
                    <div className="relative bg-black/90 shadow-[0_0_30px_rgba(212,165,55,0.45)]">
                        <canvas ref={canvasRef} className="block" aria-label="Keys to Bricks playing field" />

                        <Image
                            src="/games/keys-to-bricks/frame.webp"
                            alt=""
                            width={880}
                            height={1680}
                            unoptimized
                            priority
                            className="pointer-events-none absolute z-10 max-w-none"
                            style={{
                                left: `${(-FRAME / WIDTH) * 100}%`,
                                top: `${(-FRAME / HEIGHT) * 100}%`,
                                width: `${(1 + (FRAME * 2) / WIDTH) * 100}%`,
                                height: `${(1 + (FRAME * 2) / HEIGHT) * 100}%`,
                            }}
                        />

                        {hud.phase === "title" && (
                            <Overlay>
                                <p className="text-sm text-zinc-200">Clear lines. Stack smart. Don&apos;t hit the top.</p>
                                <GoldButton onClick={begin}>Start</GoldButton>
                                <p className="hidden text-xs leading-relaxed text-zinc-400 sm:block">
                                    ← → move · ↑ rotate · ↓ soft drop
                                    <br />
                                    Space hard drop · C hold · P pause
                                </p>
                            </Overlay>
                        )}
                        {hud.phase === "paused" && (
                            <Overlay>
                                <p className="text-2xl font-bold uppercase tracking-widest text-[#e9c46a]">Paused</p>
                                <GoldButton onClick={togglePlay}>Resume</GoldButton>
                            </Overlay>
                        )}
                        {hud.phase === "gameover" && (
                            <Overlay>
                                <p className="text-2xl font-bold uppercase tracking-widest text-red-500">Game over</p>
                                <p className="text-sm text-zinc-200">
                                    {hud.score} points · {hud.lines} lines
                                </p>
                                {hud.score > 0 && hud.score >= hud.highScore && <p className="text-xs text-lime-300">New best!</p>}
                                {hud.score > 0 && (
                                    <PostScore
                                        run={{
                                            game: "keys-to-bricks",
                                            score: hud.score,
                                            level: hud.level,
                                            moves: hud.lines,
                                            seconds: Math.round((Date.now() - startedAt.current) / 1000),
                                        }}
                                    />
                                )}
                                <GoldButton onClick={begin}>Play again</GoldButton>
                            </Overlay>
                        )}
                    </div>
                    </div>

                    {/* Right: next three */}
                    <div className="hidden flex-col gap-2 sm:flex sm:gap-3">
                        <GoldPanel title="Next" className="space-y-2">
                            {hud.queue.length ? (
                                hud.queue.map((name, i) => <PiecePreview key={i} name={name} size={i === 0 ? 20 : 15} />)
                            ) : (
                                <PiecePreview name={null} />
                            )}
                        </GoldPanel>
                        <div className="flex justify-center gap-2">
                            <IconButton label={active && hud.phase === "playing" ? "Pause" : "Play"} onClick={active ? togglePlay : begin}>
                                {hud.phase === "playing" ? <Pause className="size-4" /> : <Play className="size-4" />}
                            </IconButton>
                            <IconButton label={muted ? "Sound on" : "Sound off"} onClick={toggleMute}>
                                {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
                            </IconButton>
                        </div>
                    </div>
                </div>

                <div className="mt-3 flex justify-center gap-2 sm:hidden">
                    <IconButton label={hud.phase === "playing" ? "Pause" : "Play"} onClick={active ? togglePlay : begin}>
                        {hud.phase === "playing" ? <Pause className="size-4" /> : <Play className="size-4" />}
                    </IconButton>
                    <IconButton label={muted ? "Sound on" : "Sound off"} onClick={toggleMute}>
                        {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
                    </IconButton>
                </div>

                {/* Touch controls */}
                <div className="mt-3 grid grid-cols-6 gap-2 pointer-fine:hidden">
                    <HoldButton label="Move left" onPress={() => act((s) => shift(s, -1))} repeat>
                        <ArrowLeft />
                    </HoldButton>
                    <HoldButton label="Move right" onPress={() => act((s) => shift(s, 1))} repeat>
                        <ArrowRight />
                    </HoldButton>
                    <HoldButton label="Rotate" onPress={() => act((s) => rotate(s, 1))}>
                        <RotateCw />
                    </HoldButton>
                    <HoldButton label="Soft drop" onPress={() => act(softDrop)} repeat>
                        <ArrowDown />
                    </HoldButton>
                    <HoldButton label="Hard drop" onPress={() => act(hardDrop)}>
                        <ChevronsDown />
                    </HoldButton>
                    <HoldButton label="Hold piece" onPress={() => act(holdPiece)}>
                        <span className="text-[10px] font-bold uppercase">Hold</span>
                    </HoldButton>
                </div>
            </div>
        </div>
        </GameStage>
    )
}

function Overlay({ children }: { children: React.ReactNode }) {
    return (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/75 p-4 text-center">{children}</div>
    )
}

function GoldButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="rounded-md border-2 border-[#d4a537] bg-gradient-to-b from-[#f3d27a] via-[#d4a537] to-[#9a6f1c] px-6 py-2 text-sm font-extrabold uppercase tracking-widest text-black shadow-[0_0_16px_rgba(212,165,55,0.6)] hover:brightness-110"
        >
            {children}
        </button>
    )
}

function IconButton({ onClick, label, children }: { onClick: () => void; label: string; children: React.ReactNode }) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-label={label}
            title={label}
            className="flex size-9 items-center justify-center rounded-md border-2 border-[#d4a537] bg-black/80 text-[#e9c46a] hover:bg-[#d4a537] hover:text-black"
        >
            {children}
        </button>
    )
}

/**
 * A touch button that fires on press (not release) and, for movement, keeps
 * firing while held — waiting for the finger to lift is too slow for this game.
 */
function HoldButton({ label, onPress, repeat, children }: { label: string; onPress: () => void; repeat?: boolean; children: React.ReactNode }) {
    const timers = React.useRef<{ t?: ReturnType<typeof setTimeout>; i?: ReturnType<typeof setInterval> }>({})
    const stop = () => {
        clearTimeout(timers.current.t)
        clearInterval(timers.current.i)
        timers.current = {}
    }
    React.useEffect(() => stop, [])
    return (
        <button
            type="button"
            aria-label={label}
            onPointerDown={(e) => {
                e.preventDefault()
                onPress()
                if (repeat) timers.current.t = setTimeout(() => (timers.current.i = setInterval(onPress, 60)), 180)
            }}
            onPointerUp={stop}
            onPointerLeave={stop}
            onPointerCancel={stop}
            className="flex h-12 touch-none select-none items-center justify-center rounded-lg border-2 border-[#d4a537] bg-black/80 text-[#e9c46a] active:bg-[#d4a537] active:text-black [&_svg]:size-5"
        >
            {children}
        </button>
    )
}
