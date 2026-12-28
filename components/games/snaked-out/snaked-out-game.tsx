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
import { PostScore } from "../leaderboard"
import { CHARACTERS, ROLE_RULES, type Role } from "./characters"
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
                grow: [[660, 0.05], [990, 0.05], [1320, 0.08]],
                shrink: [[300, 0.08], [200, 0.12]],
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

/** KD's grass art for the field. */
const GRASS_SRC = "/games/snaked-out/grass.webp"

/**
 * The field's floor, drawn once per size onto an offscreen canvas: KD's grass
 * art, scaled to cover the field. Until that image has loaded (or if it fails),
 * a drawn pixel-grass floor stands in.
 */
function drawGrass(w: number, h: number, cell: number, photo: HTMLImageElement | null, dpr: number): HTMLCanvasElement {
    const canvas = document.createElement("canvas")
    if (photo && photo.complete && photo.naturalWidth > 0) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
        const g = canvas.getContext("2d")!
        const scale = Math.max(canvas.width / photo.naturalWidth, canvas.height / photo.naturalHeight)
        const dw = photo.naturalWidth * scale
        const dh = photo.naturalHeight * scale
        g.drawImage(photo, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh)
        return canvas
    }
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

/**
 * KD's coral snake (design/characters/originals/IMG_0802 and IMG_0803).
 * The scale bands are cut from KD's colour swatch; the top-down heads were
 * made from his head art with Meta's Muse Image (design/games/snaked-out/muse-heads/),
 * since the game looks straight down and KD's sheet only shows the head from
 * the front and the side.
 */
const SNAKE_ART = {
    head: "/games/snaked-out/snake/head.webp",
    open: "/games/snaked-out/snake/head-open.webp",
    red: "/games/snaked-out/snake/scales-red.webp",
    yellow: "/games/snaked-out/snake/scales-yellow.webp",
    black: "/games/snaked-out/snake/scales-black.webp",
}
type Band = "red" | "yellow" | "black"
/** Band order from the neck back: red touches yellow, as on KD's snake. */
const BANDS: Band[] = ["red", "red", "yellow", "black", "black", "yellow"]
const BAND_FALLBACK: Record<Band, string> = { red: "#d81e12", yellow: "#f5b301", black: "#151515" }
/** The scale strips are this many pixels tall; the strip is scaled to the body's width. */
const BAND_PX = 44
/** Head art: a 384px square whose skull is 178px wide. */
const HEAD_PX = 384
const HEAD_SKULL_PX = 178

export interface SnakeArt {
    head: HTMLImageElement
    open: HTMLImageElement
    bands: Record<Band, HTMLImageElement>
    patterns: Partial<Record<Band, CanvasPattern>>
}

function loadSnakeArt(): SnakeArt {
    const load = (src: string) => {
        const img = new window.Image()
        img.src = src
        return img
    }
    return {
        head: load(SNAKE_ART.head),
        open: load(SNAKE_ART.open),
        bands: { red: load(SNAKE_ART.red), yellow: load(SNAKE_ART.yellow), black: load(SNAKE_ART.black) },
        patterns: {},
    }
}

const ready = (img: HTMLImageElement) => img.complete && img.naturalWidth > 0

function bandPattern(g: CanvasRenderingContext2D, art: SnakeArt, band: Band): CanvasPattern | null {
    if (art.patterns[band]) return art.patterns[band]!
    if (!ready(art.bands[band])) return null
    const pattern = g.createPattern(art.bands[band], "repeat")
    if (pattern) art.patterns[band] = pattern
    return pattern
}

function drawSnake(g: CanvasRenderingContext2D, state: GameState, cell: number, now: number, art: SnakeArt) {
    const { snake } = state
    const c = (v: number) => v * cell + cell / 2
    const n = snake.length
    const bodyW = cell * 0.74
    // Links run from segment i back to segment i - 1; the last few taper to the tail.
    const widthOf = (i: number) => bodyW * Math.min(1, 0.55 + 0.15 * (n - 1 - i))

    g.lineCap = "round"
    g.lineJoin = "round"

    // Tail tip: a point past the last segment, away from the one before it.
    const last = snake[n - 1]
    const prev = snake[n - 2] ?? last
    const tx = last.x - prev.x
    const ty = last.y - prev.y
    const tip = { x: c(last.x) + tx * cell * 0.7, y: c(last.y) + ty * cell * 0.7 }
    const tailBase = widthOf(n - 1) / 2
    const tail = () => {
        g.beginPath()
        g.moveTo(c(last.x) - ty * tailBase, c(last.y) + tx * tailBase)
        g.lineTo(tip.x, tip.y)
        g.lineTo(c(last.x) + ty * tailBase, c(last.y) - tx * tailBase)
        g.closePath()
    }

    // 1. A dark outline under everything, like the inked edge in KD's art.
    const ink = Math.max(2, cell * 0.1)
    g.strokeStyle = "#1a0705"
    g.fillStyle = "#1a0705"
    for (let i = n - 1; i >= 1; i--) {
        g.lineWidth = widthOf(i) + ink
        g.beginPath()
        g.moveTo(c(snake[i].x), c(snake[i].y))
        g.lineTo(c(snake[i - 1].x), c(snake[i - 1].y))
        g.stroke()
    }
    g.save()
    g.lineWidth = ink
    tail()
    g.fill()
    g.stroke()
    g.restore()

    // 2. The scales, one band per segment, laid along the body so they move with it.
    for (let i = n - 1; i >= 1; i--) {
        const a = snake[i]
        const b = snake[i - 1]
        const band = BANDS[i % BANDS.length]
        const w = widthOf(i)
        const pattern = bandPattern(g, art, band)
        if (pattern) {
            const angle = Math.atan2(b.y - a.y, b.x - a.x)
            const k = w / BAND_PX
            pattern.setTransform(
                new DOMMatrix().translate(c(a.x), c(a.y)).rotate((angle * 180) / Math.PI).translate(0, -w / 2).scale(k),
            )
            g.strokeStyle = pattern
        } else {
            g.strokeStyle = BAND_FALLBACK[band]
        }
        g.lineWidth = w
        g.beginPath()
        g.moveTo(c(a.x), c(a.y))
        g.lineTo(c(b.x), c(b.y))
        g.stroke()
    }
    g.fillStyle = BAND_FALLBACK[BANDS[(n - 1) % BANDS.length]]
    tail()
    g.fill()

    // 3. A soft highlight down the back, for the glossy, rounded look.
    g.strokeStyle = "rgba(255,255,255,0.14)"
    g.lineWidth = bodyW * 0.22
    g.beginPath()
    for (let i = n - 1; i >= 0; i--) (i === n - 1 ? g.moveTo : g.lineTo).call(g, c(snake[i].x), c(snake[i].y))
    g.stroke()

    // 4. The head, turned to face the way it is going. The mouth opens when
    // something is right in front of it.
    const head = snake[0]
    const d = { right: [1, 0], left: [-1, 0], up: [0, -1], down: [0, 1] }[state.dir]
    const mouthOpen = state.tokens.some(
        (t) => (t.x === head.x + d[0] && t.y === head.y + d[1]) || (t.x === head.x + 2 * d[0] && t.y === head.y + 2 * d[1]),
    )
    const size = (HEAD_PX / HEAD_SKULL_PX) * cell * 1.05
    const img = mouthOpen && ready(art.open) ? art.open : art.head
    g.save()
    g.translate(c(head.x), c(head.y))
    g.rotate(DIR_ANGLE[state.dir])
    if (ready(img)) {
        g.drawImage(img, -size / 2, -size / 2, size, size)
        // Tongue flick on the closed head (the open head has its own).
        if (img === art.head && Math.floor(now / 180) % 4 === 0) {
            const from = size * 0.28
            g.strokeStyle = "#ff3d6e"
            g.lineWidth = Math.max(1.5, cell / 14)
            g.beginPath()
            g.moveTo(from, 0)
            g.lineTo(from + cell * 0.3, 0)
            g.lineTo(from + cell * 0.42, -cell * 0.08)
            g.moveTo(from + cell * 0.3, 0)
            g.lineTo(from + cell * 0.42, cell * 0.08)
            g.stroke()
        }
    } else {
        g.fillStyle = BAND_FALLBACK.red
        g.beginPath()
        g.ellipse(0, 0, cell * 0.55, cell * 0.45, 0, 0, Math.PI * 2)
        g.fill()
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
        // A growing child about to run off blinks.
        if (t.expiresAt !== undefined && t.expiresAt - state.tick < 20 && Math.floor(now / 120) % 2 === 0) continue

        // Faces are drawn larger than a cell; keep one on the edge inside the frame.
        const clamp = (v: number, max: number) => Math.min(Math.max(v, size / 2), max - size / 2)
        const cx = clamp(t.x * cell + cell / 2, COLS * cell)
        const cy = clamp(t.y * cell + cell / 2, ROWS * cell)
        const glow = ROLE_RULES[role].glow

        const img = images.get(t.character.id)
        if (img?.complete && img.naturalWidth > 0) {
            g.drawImage(img, cx - size / 2, cy - size / 2, size, size)
        } else {
            g.fillStyle = glow
            g.beginPath()
            g.arc(cx, cy, size / 2.4, 0, Math.PI * 2)
            g.fill()
        }

        // The ring goes on top of the round face tile, so the colour that
        // says what this character does is always visible.
        g.save()
        g.shadowColor = glow
        g.shadowBlur = role === "kane" ? cell * (0.5 + 0.35 * Math.sin(now / 150)) : cell * 0.4
        g.strokeStyle = glow
        g.lineWidth = Math.max(2, cell / 8)
        g.beginPath()
        g.arc(cx, cy, size / 2 - g.lineWidth / 2, 0, Math.PI * 2)
        g.stroke()
        g.restore()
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
    const of = (role: Role) => CHARACTERS.filter((c) => c.role === role)
    const rows: { role: Role; title: string; detail: string; tone: string; faces: typeof CHARACTERS }[] = [
        { role: "person", title: "Eat humans", detail: `+${ROLE_RULES.person.grow} length · ${ROLE_RULES.person.points} pts`, tone: "text-amber-300", faces: of("person").slice(0, 1) },
        { role: "grow", title: "Kane's children who grow you", detail: `+${ROLE_RULES.grow.grow} length · ${ROLE_RULES.grow.points} pts · they run off fast!`, tone: "text-emerald-300", faces: of("grow") },
        { role: "shrink", title: "Kane's children who shrink you", detail: `${ROLE_RULES.shrink.grow} length`, tone: "text-sky-300", faces: of("shrink") },
        { role: "kane", title: "Eat Kane", detail: "Lose a life!", tone: "text-red-400", faces: of("kane") },
    ]
    return (
        <NeonBox className="border-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.5)]">
            <h2 className="mb-2 text-center font-[family-name:var(--font-arcade)] text-[11px] text-amber-300">Game brief</h2>
            <p className="mb-3 text-xs leading-relaxed text-zinc-200">
                You are the Snake, the villain in reverse. Eat the people of Kane&apos;s World to grow longer and build
                power, but every target comes with a cost.
            </p>
            <ul className="space-y-3">
                {rows.map((r) => (
                    <li key={r.role} className="text-xs leading-tight">
                        <div className="flex items-center gap-3">
                            {r.faces.length === 1 && (
                                <Image src={r.faces[0].image} alt="" width={40} height={40} className="size-10 shrink-0 rounded-full" />
                            )}
                            <div>
                                <div className={cn("font-bold uppercase", r.tone)}>{r.title}</div>
                                <div className="text-zinc-300">{r.detail}</div>
                            </div>
                        </div>
                        {r.faces.length > 1 && (
                            <div className="mt-1.5 grid grid-cols-6 gap-1">
                                {r.faces.map((c) => (
                                    <figure key={c.id} className="flex flex-col items-center gap-0.5">
                                        <Image
                                            src={c.image}
                                            alt={c.name}
                                            width={36}
                                            height={36}
                                            className="size-9 rounded-full"
                                            style={{ boxShadow: `0 0 0 2px ${ROLE_RULES[r.role].glow}` }}
                                        />
                                        <figcaption className="max-w-full truncate text-[9px] text-zinc-400">{c.name}</figcaption>
                                    </figure>
                                ))}
                            </div>
                        )}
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

    // When the current run began, for the leaderboard.
    const startedAt = React.useRef(0)
    const begin = React.useCallback(() => {
        startedAt.current = Date.now()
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
        const snakeArt = loadSnakeArt()
        const images = new Map<string, HTMLImageElement>()
        for (const c of CHARACTERS) {
            const img = new window.Image()
            img.src = c.image
            images.set(c.id, img)
        }

        let cell = 24
        let grass: HTMLCanvasElement | null = null
        const grassPhoto = new window.Image()
        // Redraw the floor once the art arrives; the drawn grass covers until then.
        grassPhoto.onload = () => resize()
        grassPhoto.src = GRASS_SRC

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
            grass = drawGrass(w, h, cell, grassPhoto, dpr)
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
            const interval = tickMs(s.level, s.eatenThisLevel)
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
                drawSnake(g, s, cell, now, snakeArt)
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
                <Image src="/games/snaked-out/logo.webp" alt="Kane's Snaked Out" width={1200} height={800} className="rounded-lg" priority />
                <div className="font-sans">
                    <Legend />
                </div>
            </aside>

            <div className="mx-auto w-full max-w-[560px]">
                <div
                    className="mx-auto"
                    // Full screen: the field shrinks to leave room for the bars and
                    // the d-pad, so nothing is cut off and nothing needs scrolling.
                    // The d-pad sits outside this box, so it keeps the full width.
                    style={immersive ? { maxWidth: "calc((100dvh - 330px) * 17 / 19 + 8px)" } : undefined}
                >
                {/* Top bar (hidden full screen: the bottom bar has the score) */}
                <div className={cn("mb-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2", immersive && "hidden")}>
                    <NeonBox className="text-center">
                        <div className="text-[10px] text-amber-400 sm:text-xs">1UP</div>
                        <div className="text-xs text-zinc-100 sm:text-sm">{pad(hud.score)}</div>
                    </NeonBox>
                    <Image
                        src="/games/snaked-out/logo.webp"
                        alt="Kane's Snaked Out"
                        width={1200}
                        height={800}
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
                            <Image src="/games/snaked-out/logo.webp" alt="" width={1200} height={800} className="hidden w-64 lg:block" />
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
                            {hud.score > 0 && (
                                <PostScore
                                    run={{ game: "snaked-out", score: hud.score, level: hud.level, seconds: Math.round((Date.now() - startedAt.current) / 1000) }}
                                />
                            )}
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
                </div>

                {/* Controls */}
                <div className="mt-4 flex items-center justify-between gap-3">
                    <div className={cn("flex gap-2 pointer-coarse:flex-col", immersive && "flex-col")}>
                        <IconButton onClick={active ? pause : begin} label={hud.phase === "playing" || hud.phase === "ready" ? "Pause" : "Play"}>
                            {hud.phase === "playing" || hud.phase === "ready" ? <Pause className="size-5" /> : <Play className="size-5" />}
                        </IconButton>
                        <IconButton onClick={toggleMute} label={muted ? "Sound on" : "Sound off"}>
                            {muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
                        </IconButton>
                    </div>

                    {/* D-pad, for touch screens, and for a narrow desktop window once the
                        game is full screen. Swiping on the field works too. */}
                    <div className={cn("max-w-[340px] flex-1 grid-cols-3 gap-2 pointer-coarse:grid", immersive ? "grid" : "hidden")}>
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
    // Lit for a moment after each press: a quick tap is over too fast for
    // :active to be noticed.
    const [lit, setLit] = React.useState(false)
    const timer = React.useRef<number | undefined>(undefined)
    React.useEffect(() => () => window.clearTimeout(timer.current), [])

    return (
        <button
            type="button"
            aria-label={`Move ${dir}`}
            // pointerdown, not click: a click waits for the finger to lift, which
            // is too late for a turn in a fast game.
            onPointerDown={(e) => {
                e.preventDefault()
                onPress(dir)
                setLit(true)
                window.clearTimeout(timer.current)
                timer.current = window.setTimeout(() => setLit(false), 180)
            }}
            className={cn(
                "flex h-[68px] w-full touch-none select-none items-center justify-center rounded-xl border-2 border-fuchsia-500 bg-fuchsia-950/80 text-white active:border-amber-200 active:bg-amber-400 active:text-black [&_svg]:size-10 [&_svg]:stroke-[3]",
                lit && "border-amber-200 bg-amber-400 text-black shadow-[0_0_18px_rgba(251,191,36,0.8)]",
            )}
        >
            {children}
        </button>
    )
}
