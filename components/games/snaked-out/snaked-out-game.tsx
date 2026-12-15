"use client"

/**
 * Kane's Snaked Out — the playable game.
 *
 * Rules live in ./engine.ts; this file only draws the state, runs the clock
 * and turns input into engine calls. The layout follows the client's mockup
 * (design/games/snaked-out/IMG_0356.png): a neon frame with 1UP and HIGH SCORE
 * across the top, LIVES / LEVEL / SCORE across the bottom, and the Game Brief
 * and Legend beside the field on wide screens.
 */

import * as React from "react"
import Image from "next/image"
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Pause, Play, Volume2, VolumeX } from "lucide-react"

import { cn } from "@/lib/utils"
import { GameStage, useGameStage } from "../game-stage"
import { CHARACTERS, ROLE_RULES } from "./characters"
import {
    COLS,
    ROWS,
    newGame,
    start,
    step,
    tickMs,
    togglePause,
    turn,
    type Dir,
    type GameEvent,
    type GameState,
    type Phase,
} from "./engine"

const HIGH_SCORE_KEY = "snaked-out:high-score"
const MUTE_KEY = "snaked-out:muted"

// ------------------------------------------------------------------ sound

/** Tiny square-wave blips, generated rather than loaded: no audio files to ship. */
function useSound(muted: boolean) {
    const ctxRef = React.useRef<AudioContext | null>(null)

    return React.useCallback(
        (event: GameEvent) => {
            if (muted || typeof window === "undefined") return
            const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
            if (!Ctor) return
            ctxRef.current ??= new Ctor()
            const ctx = ctxRef.current
            if (ctx.state === "suspended") void ctx.resume()

            const notes: Record<GameEvent, [number, number][]> = {
                eat: [[660, 0.05], [880, 0.05]],
                child: [[660, 0.05], [990, 0.05], [1320, 0.08]],
                spirit: [[300, 0.08], [200, 0.12]],
                kane: [[220, 0.12], [160, 0.12], [110, 0.25]],
                crash: [[180, 0.1], [120, 0.2]],
                levelup: [[523, 0.08], [659, 0.08], [784, 0.08], [1047, 0.16]],
                extralife: [[784, 0.06], [1047, 0.06], [1568, 0.12]],
                gameover: [[392, 0.18], [330, 0.18], [262, 0.18], [196, 0.4]],
            }
            let t = ctx.currentTime
            for (const [freq, dur] of notes[event]) {
                const osc = ctx.createOscillator()
                const gain = ctx.createGain()
                osc.type = "square"
                osc.frequency.value = freq
                gain.gain.setValueAtTime(0.06, t)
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

// ---------------------------------------------------------------- drawing

/** Seeded random, so the grass does not reshuffle every time the board resizes. */
function seeded(seed: number) {
    return () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296
        return seed / 4294967296
    }
}

/** The jungle floor, drawn once per size onto an offscreen canvas. */
function drawGrass(w: number, h: number, cell: number): HTMLCanvasElement {
    const canvas = document.createElement("canvas")
    canvas.width = w
    canvas.height = h
    const g = canvas.getContext("2d")!
    const rand = seeded(7)

    g.fillStyle = "#2c5e1c"
    g.fillRect(0, 0, w, h)

    // Pixel noise: the chunky retro texture in the mockup.
    const px = Math.max(3, Math.round(cell / 8))
    const shades = ["#28561a", "#316a20", "#2a5a1b", "#357124"]
    for (let y = 0; y < h; y += px) {
        for (let x = 0; x < w; x += px) {
            if (rand() < 0.45) {
                g.fillStyle = shades[Math.floor(rand() * shades.length)]
                g.fillRect(x, y, px, px)
            }
        }
    }

    // Tufts, flowers and rocks.
    for (let i = 0; i < (COLS * ROWS) / 5; i++) {
        const x = rand() * w
        const y = rand() * h
        const r = rand()
        if (r < 0.65) {
            g.fillStyle = rand() < 0.5 ? "#4f9a2c" : "#63b437"
            for (let b = -1; b <= 1; b++) g.fillRect(x + b * px * 1.5, y - px * (b === 0 ? 3 : 2), px, px * (b === 0 ? 3 : 2))
        } else if (r < 0.9) {
            g.fillStyle = rand() < 0.5 ? "#ffd23f" : "#ff8fc7"
            g.fillRect(x - px, y, px, px)
            g.fillRect(x + px, y, px, px)
            g.fillRect(x, y - px, px, px)
            g.fillRect(x, y + px, px, px)
            g.fillStyle = "#c0561f"
            g.fillRect(x, y, px, px)
        } else {
            g.fillStyle = "#6b6f75"
            g.fillRect(x, y, px * 4, px * 2)
            g.fillStyle = "#8d9299"
            g.fillRect(x + px, y - px, px * 2, px)
        }
    }
    return canvas
}

const DIR_ANGLE: Record<Dir, number> = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 }

function drawSnake(g: CanvasRenderingContext2D, state: GameState, cell: number, now: number) {
    const { snake } = state
    const c = (v: number) => v * cell + cell / 2

    // A continuous body line underneath, so the segments read as one snake.
    g.lineCap = "round"
    g.lineJoin = "round"
    g.strokeStyle = "#5c1420"
    g.lineWidth = cell * 0.86
    g.beginPath()
    snake.forEach((p, i) => (i === 0 ? g.moveTo(c(p.x), c(p.y)) : g.lineTo(c(p.x), c(p.y))))
    g.stroke()

    // Scales: gold and maroon checks, tapering towards the tail.
    for (let i = snake.length - 1; i >= 1; i--) {
        const p = snake[i]
        const taper = 0.8 - (0.25 * i) / Math.max(snake.length, 8)
        const s = cell * taper
        const x = c(p.x) - s / 2
        const y = c(p.y) - s / 2
        g.fillStyle = i % 2 ? "#e3a41b" : "#c7471f"
        g.beginPath()
        g.roundRect(x, y, s, s, s * 0.3)
        g.fill()
        const q = s / 4
        g.fillStyle = i % 2 ? "#7a1d2b" : "#f2c23a"
        for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) if ((r + k) % 2 === 0 && (r + k) % 4 !== 0) g.fillRect(x + k * q, y + r * q, q, q)
    }

    // Head.
    const head = snake[0]
    g.save()
    g.translate(c(head.x), c(head.y))
    g.rotate(DIR_ANGLE[state.dir])
    const hs = cell * 1.0
    g.fillStyle = "#e3a41b"
    g.beginPath()
    g.roundRect(-hs / 2, -hs / 2, hs, hs, hs * 0.4)
    g.fill()
    g.fillStyle = "#7a1d2b"
    g.fillRect(-hs * 0.35, -hs * 0.1, hs * 0.2, hs * 0.2)
    // Tongue, flicking.
    if (Math.floor(now / 180) % 3 === 0) {
        g.strokeStyle = "#ff2d55"
        g.lineWidth = Math.max(2, cell / 12)
        g.beginPath()
        g.moveTo(hs / 2, 0)
        g.lineTo(hs * 0.85, 0)
        g.lineTo(hs, -hs * 0.12)
        g.moveTo(hs * 0.85, 0)
        g.lineTo(hs, hs * 0.12)
        g.stroke()
    }
    // Eyes.
    for (const side of [-1, 1]) {
        g.fillStyle = "#fff36b"
        g.beginPath()
        g.arc(hs * 0.12, side * hs * 0.24, hs * 0.14, 0, Math.PI * 2)
        g.fill()
        g.fillStyle = "#111"
        g.fillRect(hs * 0.1, side * hs * 0.24 - hs * 0.1, hs * 0.05, hs * 0.2)
    }
    g.restore()
}

function drawTokens(
    g: CanvasRenderingContext2D,
    state: GameState,
    cell: number,
    images: Map<string, HTMLImageElement>,
    now: number,
) {
    const size = cell * 1.5
    for (const t of state.tokens) {
        const { role } = t.character
        // A child about to run off blinks.
        if (t.expiresAt !== undefined && t.expiresAt - state.tick < 20 && Math.floor(now / 120) % 2 === 0) continue

        // Faces are drawn larger than a cell; keep one on the edge inside the frame.
        const clamp = (v: number, max: number) => Math.min(Math.max(v, size / 2), max - size / 2)
        const cx = clamp(t.x * cell + cell / 2, COLS * cell)
        const cy = clamp(t.y * cell + cell / 2, ROWS * cell)
        const glow = ROLE_RULES[role].glow
        g.save()
        g.shadowColor = glow
        g.shadowBlur = role === "kane" ? cell * (0.5 + 0.35 * Math.sin(now / 150)) : cell * 0.4
        g.strokeStyle = glow
        g.lineWidth = Math.max(2, cell / 10)
        g.beginPath()
        g.arc(cx, cy, size / 2 - 1, 0, Math.PI * 2)
        g.stroke()
        g.restore()

        const img = images.get(t.character.id)
        if (img?.complete && img.naturalWidth > 0) {
            g.drawImage(img, cx - size / 2, cy - size / 2, size, size)
        } else {
            g.fillStyle = glow
            g.beginPath()
            g.arc(cx, cy, size / 2.4, 0, Math.PI * 2)
            g.fill()
        }
    }
}

function drawPopups(g: CanvasRenderingContext2D, state: GameState, cell: number, frac: number) {
    g.textAlign = "center"
    g.textBaseline = "middle"
    g.font = `${Math.max(10, Math.round(cell * 0.5))}px var(--font-arcade), monospace`
    for (const p of state.popups) {
        const age = (state.tick - p.born + frac) / 12
        g.globalAlpha = Math.max(0, 1 - age)
        g.fillStyle = "#000"
        const x = Math.min(Math.max(p.x * cell + cell / 2, cell * 2.5), COLS * cell - cell * 2.5)
        const y = p.y * cell - age * cell * 1.5
        g.fillText(p.text, x + 2, y + 2)
        g.fillStyle = p.color
        g.fillText(p.text, x, y)
    }
    g.globalAlpha = 1
}

// ------------------------------------------------------------------- HUD

interface Hud {
    phase: Phase
    score: number
    highScore: number
    lives: number
    level: number
}

const pad = (n: number) => String(n).padStart(6, "0")

function NeonBox({ className, children }: { className?: string; children: React.ReactNode }) {
    return (
        <div
            className={cn(
                "rounded-md border-2 border-fuchsia-500 bg-black/80 px-1.5 py-2 sm:px-3 shadow-[0_0_12px_rgba(217,70,239,0.6),inset_0_0_8px_rgba(217,70,239,0.35)]",
                className,
            )}
        >
            {children}
        </div>
    )
}

function SnakeLifeIcon({ lost }: { lost?: boolean }) {
    return (
        <svg viewBox="0 0 24 16" className={cn("h-3 w-4 sm:h-4 sm:w-6", lost ? "text-zinc-600" : "text-amber-400")} aria-hidden="true">
            <path
                d="M2 12c3 0 3-6 7-6s3 6 7 6 4-4 4-6"
                fill="none"
                stroke="currentColor"
                strokeWidth="3.2"
                strokeLinecap="round"
            />
            <circle cx="20.5" cy="5" r="2.6" fill="currentColor" />
        </svg>
    )
}

function Legend() {
    const sample = (role: string) => CHARACTERS.find((c) => c.role === role)!.image
    const rows: { role: string; title: string; detail: string; tone: string }[] = [
        { role: "person", title: "Eat people", detail: `+${ROLE_RULES.person.grow} length · ${ROLE_RULES.person.points} pts`, tone: "text-amber-300" },
        { role: "child", title: "Eat Kane's children", detail: `+${ROLE_RULES.child.grow} length · ${ROLE_RULES.child.points} pts · they run off fast!`, tone: "text-fuchsia-300" },
        { role: "spirit", title: "Eat spirits", detail: `${ROLE_RULES.spirit.grow} length`, tone: "text-sky-300" },
        { role: "kane", title: "Eat Kane", detail: "Lose a life!", tone: "text-red-400" },
    ]
    return (
        <NeonBox className="border-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.5)]">
            <h2 className="mb-2 text-center font-[family-name:var(--font-arcade)] text-[11px] text-amber-300">Game brief</h2>
            <p className="mb-3 text-xs leading-relaxed text-zinc-200">
                You are the Snake, the villain in reverse. Eat the people of Kane&apos;s World to grow longer and build
                power, but every target comes with a cost.
            </p>
            <ul className="space-y-2">
                {rows.map((r) => (
                    <li key={r.role} className="flex items-center gap-3">
                        <Image src={sample(r.role)} alt="" width={40} height={40} className="size-10 shrink-0" />
                        <div className="text-xs leading-tight">
                            <div className={cn("font-bold uppercase", r.tone)}>{r.title}</div>
                            <div className="text-zinc-300">{r.detail}</div>
                        </div>
                    </li>
                ))}
            </ul>
            <p className="mt-3 border-t border-zinc-700 pt-2 text-[11px] leading-relaxed text-zinc-400">
                Hitting the edge or your own tail also costs a life. Extra life every 10,000 points.
            </p>
        </NeonBox>
    )
}

// ------------------------------------------------------------------ game

export function SnakedOutGame() {
    const stateRef = React.useRef<GameState>(newGame(0))
    const canvasRef = React.useRef<HTMLCanvasElement>(null)
    const boardRef = React.useRef<HTMLDivElement>(null)
    const [hud, setHud] = React.useState<Hud>({ phase: "title", score: 0, highScore: 0, lives: 3, level: 1 })
    const [muted, setMuted] = React.useState(false)
    const play = useSound(muted)
    const playRef = React.useRef(play)
    playRef.current = play

    // Restore the saved high score and mute setting.
    React.useEffect(() => {
        const saved = Number(localStorage.getItem(HIGH_SCORE_KEY)) || 0
        stateRef.current.highScore = saved
        setHud((h) => ({ ...h, highScore: saved }))
        setMuted(localStorage.getItem(MUTE_KEY) === "1")
    }, [])

    const syncHud = React.useCallback(() => {
        const s = stateRef.current
        setHud((h) =>
            h.phase === s.phase && h.score === s.score && h.highScore === s.highScore && h.lives === s.lives && h.level === s.level
                ? h
                : { phase: s.phase, score: s.score, highScore: s.highScore, lives: s.lives, level: s.level },
        )
    }, [])

    // Full screen on phones while playing. Leaving it pauses the game, so the
    // snake is not left running behind the page. ("ready" is the moment
    // before the snake moves; it pauses too.)
    const stage = useGameStage({
        onLeave: () => {
            const s = stateRef.current
            if (s.phase === "playing" || s.phase === "ready") {
                s.phase = "paused"
                syncHud()
            }
        },
    })
    const enterStage = stage.enter

    const begin = React.useCallback(() => {
        stateRef.current = start(stateRef.current)
        syncHud()
        enterStage()
    }, [syncHud, enterStage])

    const pause = React.useCallback(() => {
        const resuming = stateRef.current.phase === "paused"
        togglePause(stateRef.current)
        syncHud()
        if (resuming) enterStage()
    }, [syncHud, enterStage])

    const steer = React.useCallback(
        (dir: Dir) => {
            const s = stateRef.current
            if (s.phase === "title" || s.phase === "gameover") return
            if (s.phase === "paused") togglePause(s)
            turn(s, dir)
            syncHud()
        },
        [syncHud],
    )

    // ---- the loop
    React.useEffect(() => {
        const canvas = canvasRef.current!
        const board = boardRef.current!
        const g = canvas.getContext("2d")!
        const images = new Map<string, HTMLImageElement>()
        for (const c of CHARACTERS) {
            const img = new window.Image()
            img.src = c.image
            images.set(c.id, img)
        }

        let cell = 24
        let grass: HTMLCanvasElement | null = null

        const resize = () => {
            const dpr = window.devicePixelRatio || 1
            const width = board.clientWidth
            cell = Math.floor(width / COLS)
            const w = cell * COLS
            const h = cell * ROWS
            canvas.style.width = `${w}px`
            canvas.style.height = `${h}px`
            canvas.width = Math.round(w * dpr)
            canvas.height = Math.round(h * dpr)
            g.setTransform(dpr, 0, 0, dpr, 0, 0)
            g.imageSmoothingEnabled = true
            grass = drawGrass(w, h, cell)
        }
        resize()
        const observer = new ResizeObserver(resize)
        observer.observe(board)

        let raf = 0
        let last = performance.now()
        let acc = 0

        const frame = (now: number) => {
            const s = stateRef.current
            acc += Math.min(now - last, 250)
            last = now
            const interval = tickMs(s.level)
            while (acc >= interval) {
                acc -= interval
                step(s)
                for (const e of s.events) playRef.current(e)
                if (s.events.includes("gameover")) localStorage.setItem(HIGH_SCORE_KEY, String(s.highScore))
                if (s.events.length > 0 || s.phase !== "playing") syncHud()
            }

            if (grass) g.drawImage(grass, 0, 0, cell * COLS, cell * ROWS)
            if (s.phase !== "title") {
                drawTokens(g, s, cell, images, now)
                drawSnake(g, s, cell, now)
                drawPopups(g, s, cell, acc / interval)
            }
            raf = requestAnimationFrame(frame)
        }
        raf = requestAnimationFrame(frame)

        return () => {
            cancelAnimationFrame(raf)
            observer.disconnect()
            localStorage.setItem(HIGH_SCORE_KEY, String(stateRef.current.highScore))
        }
    }, [syncHud])

    // ---- keyboard
    React.useEffect(() => {
        const keys: Record<string, Dir> = {
            ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
            w: "up", s: "down", a: "left", d: "right", W: "up", S: "down", A: "left", D: "right",
        }
        const onKey = (e: KeyboardEvent) => {
            if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select")) return
            const s = stateRef.current
            const active = s.phase !== "title" && s.phase !== "gameover"
            if (keys[e.key]) {
                if (active) {
                    e.preventDefault()
                    steer(keys[e.key])
                }
            } else if (e.key === "Enter" || e.key === " ") {
                if (!active) {
                    e.preventDefault()
                    begin()
                } else if (e.key === " ") {
                    e.preventDefault()
                    pause()
                }
            } else if ((e.key === "p" || e.key === "P" || e.key === "Escape") && active) {
                pause()
            }
        }
        window.addEventListener("keydown", onKey)
        return () => window.removeEventListener("keydown", onKey)
    }, [begin, pause, steer])

    // Pause when the tab is hidden, so a life is not lost while away.
    React.useEffect(() => {
        const onHide = () => {
            if (document.hidden && stateRef.current.phase === "playing") pause()
        }
        document.addEventListener("visibilitychange", onHide)
        return () => document.removeEventListener("visibilitychange", onHide)
    }, [pause])

    // ---- swipe
    const touchStart = React.useRef<{ x: number; y: number } | null>(null)
    const onTouchStart = (e: React.TouchEvent) => {
        const t = e.touches[0]
        touchStart.current = { x: t.clientX, y: t.clientY }
    }
    const onTouchEnd = (e: React.TouchEvent) => {
        const from = touchStart.current
        touchStart.current = null
        if (!from) return
        const t = e.changedTouches[0]
        const dx = t.clientX - from.x
        const dy = t.clientY - from.y
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return
        steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up")
    }

    const toggleMute = () => {
        setMuted((m) => {
            localStorage.setItem(MUTE_KEY, m ? "0" : "1")
            return !m
        })
    }

    const active = hud.phase !== "title" && hud.phase !== "gameover"

    const immersive = stage.immersive

    return (
        <GameStage stage={stage} title="Kane's Snaked Out" background="radial-gradient(ellipse at top, #2a0f33 0%, #050505 65%)">
        <div className={cn("mx-auto grid max-w-5xl gap-6 font-[family-name:var(--font-arcade)]", !immersive && "lg:grid-cols-[260px_1fr]")}>
            <aside className={cn("hidden flex-col gap-4", !immersive && "lg:flex")}>
                <Image src="/games/snaked-out/logo.png" alt="Kane's Snaked Out" width={352} height={330} className="rounded-lg" priority />
                <div className="font-sans">
                    <Legend />
                </div>
            </aside>

            <div
                className="mx-auto w-full max-w-[560px]"
                // Full screen: the field shrinks to leave room for the bars and
                // the d-pad, so nothing is cut off and nothing needs scrolling.
                style={immersive ? { maxWidth: "min(560px, calc((100dvh - 330px) * 17 / 19 + 8px))" } : undefined}
            >
                {/* Top bar (hidden full screen: the bottom bar has the score) */}
                <div className={cn("mb-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2", immersive && "hidden")}>
                    <NeonBox className="text-center">
                        <div className="text-[10px] text-amber-400 sm:text-xs">1UP</div>
                        <div className="text-xs text-zinc-100 sm:text-sm">{pad(hud.score)}</div>
                    </NeonBox>
                    <Image
                        src="/games/snaked-out/logo.png"
                        alt="Kane's Snaked Out"
                        width={352}
                        height={330}
                        className="h-16 w-auto lg:hidden"
                        priority
                    />
                    <div className="hidden lg:block" />
                    <NeonBox className="text-center">
                        <div className="text-[10px] text-amber-400 sm:text-xs">HIGH SCORE</div>
                        <div className="text-xs text-zinc-100 sm:text-sm">{pad(hud.highScore)}</div>
                    </NeonBox>
                </div>

                {/* Field */}
                <div
                    ref={boardRef}
                    className="relative w-full overflow-hidden rounded-lg border-4 border-fuchsia-500 bg-[#2c5e1c] shadow-[0_0_24px_rgba(217,70,239,0.55)]"
                    style={{ aspectRatio: `${COLS} / ${ROWS}` }}
                    onTouchStart={onTouchStart}
                    onTouchEnd={onTouchEnd}
                >
                    <canvas ref={canvasRef} className="mx-auto block touch-none" aria-label="Kane's Snaked Out game field" />

                    {hud.phase === "title" && (
                        <Overlay>
                            {/* Narrow screens already show the logo above the field, and
                                there is no room for it and the brief; Start comes first
                                so it is never pushed out of view. */}
                            <Image src="/games/snaked-out/logo.png" alt="" width={352} height={330} className="hidden w-64 lg:block" />
                            <StartButton onClick={begin}>Press start</StartButton>
                            <p className="hidden text-[10px] text-zinc-300 sm:block">Arrow keys or WASD to move · Space to pause</p>
                            <p className="text-[9px] leading-relaxed text-zinc-300 pointer-fine:hidden">Swipe or use the arrows below to move</p>
                            <div className="w-full max-w-xs font-sans lg:hidden">
                                <Legend />
                            </div>
                        </Overlay>
                    )}
                    {hud.phase === "paused" && (
                        <Overlay>
                            <p className="text-xl text-amber-300">Paused</p>
                            <StartButton onClick={pause}>Resume</StartButton>
                        </Overlay>
                    )}
                    {hud.phase === "gameover" && (
                        <Overlay>
                            <p className="text-2xl text-red-500 [text-shadow:0_0_12px_#f00]">Game over</p>
                            <p className="text-sm text-zinc-100">Score {pad(hud.score)}</p>
                            {hud.score > 0 && hud.score >= hud.highScore && <p className="text-xs text-lime-300">New high score!</p>}
                            <StartButton onClick={begin}>Play again</StartButton>
                        </Overlay>
                    )}
                    {hud.phase === "ready" && (
                        <div className="pointer-events-none absolute inset-x-0 top-1/3 text-center text-lg text-amber-300 [text-shadow:0_0_10px_#000,0_0_4px_#000]">
                            Ready!
                        </div>
                    )}
                </div>

                {/* Bottom bar */}
                <div className="mt-3 grid grid-cols-3 items-stretch gap-2">
                    <NeonBox className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
                        <span className="text-[8px] text-amber-400 sm:text-xs">LIVES</span>
                        <span className="flex gap-0.5">
                            {Array.from({ length: Math.max(3, hud.lives) }).map((_, i) => (
                                <SnakeLifeIcon key={i} lost={i >= hud.lives} />
                            ))}
                        </span>
                    </NeonBox>
                    <NeonBox className="flex items-center justify-center border-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.5)]">
                        <span className="text-xs text-amber-300 sm:text-base">LEVEL {hud.level}</span>
                    </NeonBox>
                    <NeonBox className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
                        <span className="text-[8px] text-amber-400 sm:text-xs">SCORE</span>
                        <span className="text-[10px] text-zinc-100 sm:text-xs">{pad(hud.score)}</span>
                    </NeonBox>
                </div>

                {/* Controls */}
                <div className="mt-4 flex items-center justify-between gap-4">
                    <div className="flex gap-2">
                        <IconButton onClick={active ? pause : begin} label={hud.phase === "playing" || hud.phase === "ready" ? "Pause" : "Play"}>
                            {hud.phase === "playing" || hud.phase === "ready" ? <Pause className="size-5" /> : <Play className="size-5" />}
                        </IconButton>
                        <IconButton onClick={toggleMute} label={muted ? "Sound on" : "Sound off"}>
                            {muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
                        </IconButton>
                    </div>

                    {/* D-pad, for touch screens. Swiping on the field works too. */}
                    <div className="hidden grid-cols-3 gap-1 pointer-coarse:grid">
                        <span />
                        <PadButton dir="up" onPress={steer}><ArrowUp /></PadButton>
                        <span />
                        <PadButton dir="left" onPress={steer}><ArrowLeft /></PadButton>
                        <PadButton dir="down" onPress={steer}><ArrowDown /></PadButton>
                        <PadButton dir="right" onPress={steer}><ArrowRight /></PadButton>
                    </div>
                </div>
            </div>
        </div>
        </GameStage>
    )
}

function Overlay({ children }: { children: React.ReactNode }) {
    return (
        <div className="absolute inset-0 overflow-y-auto bg-black/70 p-4 text-center backdrop-blur-[2px]">
            {/* min-h-full + my-auto centres short content but lets tall content
                scroll from its top, where justify-center would clip it. */}
            <div className="flex min-h-full flex-col items-center justify-center gap-4">{children}</div>
        </div>
    )
}

function StartButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="animate-pulse rounded-md border-2 border-amber-400 bg-black/80 px-5 py-3 text-sm uppercase text-amber-300 shadow-[0_0_14px_rgba(251,191,36,0.6)] hover:animate-none hover:bg-amber-400 hover:text-black"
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
            className="flex size-11 items-center justify-center rounded-md border-2 border-fuchsia-500 bg-black/80 text-fuchsia-200 hover:bg-fuchsia-500 hover:text-black"
        >
            {children}
        </button>
    )
}

function PadButton({ dir, onPress, children }: { dir: Dir; onPress: (d: Dir) => void; children: React.ReactNode }) {
    return (
        <button
            type="button"
            aria-label={`Move ${dir}`}
            // pointerdown, not click: a click waits for the finger to lift, which
            // is too late for a turn in a fast game.
            onPointerDown={(e) => {
                e.preventDefault()
                onPress(dir)
            }}
            className="flex size-14 items-center justify-center rounded-lg border-2 border-fuchsia-500 bg-black/80 text-fuchsia-200 active:bg-fuchsia-500 active:text-black [&_svg]:size-6"
        >
            {children}
        </button>
    )
}
