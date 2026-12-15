"use client"

/**
 * Kane's Solitaire — the playable game.
 *
 * Rules live in ./engine.ts. This file draws the table and turns pointer input
 * into engine calls. The look follows the client's mockup
 * (design/games/solitaire/IMG_0357.png): a weathered wooden table, parchment
 * cards with character portraits, the cosmic card back, dark foundation slots
 * with gold suits, and New Game / Restart / Undo / Hint plaques underneath.
 *
 * Moving cards: drag them, or tap one to send it to the best place (home to
 * its foundation first, otherwise the first column that takes it). Tapping
 * works the same with a mouse and a finger, so the game needs nothing extra
 * for phones.
 */

import * as React from "react"
import Image from "next/image"

import { Maximize2 } from "lucide-react"

import { cn } from "@/lib/utils"
import { GameStage, useGameStage } from "../game-stage"
import {
    autoTarget,
    canFinish,
    deal,
    draw,
    finishStep,
    hint as findHint,
    isRed,
    isWon,
    liftable,
    move,
    newSeed,
    rankLabel,
    SUITS,
    type Card,
    type GameState,
    type Hint,
    type Pile,
    type Suit,
} from "./engine"

const SUIT_GLYPH: Record<Suit, string> = { S: "♠", H: "♥", D: "♦", C: "♣" }
const SUIT_NAME: Record<Suit, string> = { S: "spades", H: "hearts", D: "diamonds", C: "clubs" }
const RANK_NAME = ["", "Ace", "2", "3", "4", "5", "6", "7", "8", "9", "10", "Jack", "Queen", "King"]

/**
 * Ranks that have a character portrait in the concept art. The same portrait
 * is used for all four suits of a rank until the client supplies a full deck;
 * the other ranks get a large suit symbol, like the Ace in the mockup.
 */
const PORTRAIT_RANKS = new Set([7, 8, 9, 10, 11, 12, 13])
const portraitSrc = (rank: number) => `/games/solitaire/cards/${rankLabel(rank)}.webp`

const WOOD: React.CSSProperties = {
    backgroundColor: "#4a2e1b",
    backgroundImage: [
        "repeating-linear-gradient(180deg, rgba(0,0,0,0) 0px, rgba(0,0,0,0) 46px, rgba(0,0,0,0.45) 47px, rgba(0,0,0,0.45) 49px)",
        "repeating-linear-gradient(90deg, rgba(255,220,170,0.05) 0px, rgba(0,0,0,0.06) 3px, rgba(255,220,170,0.03) 7px, rgba(0,0,0,0.08) 13px)",
        "radial-gradient(ellipse at 50% 30%, #6b4428 0%, #3d2414 80%)",
    ].join(","),
}

const label = (c: Card) => `${RANK_NAME[c.rank]} of ${SUIT_NAME[c.suit]}`
const pileKey = (p: Pile) => (p.kind === "tableau" ? `t${p.index}` : p.kind === "foundation" ? `f${p.suit}` : "w")

// ----------------------------------------------------------------- cards

function CardFace({ card }: { card: Card }) {
    const color = isRed(card.suit) ? "text-[#b3121b]" : "text-[#161616]"
    const glyph = SUIT_GLYPH[card.suit]
    const portrait = PORTRAIT_RANKS.has(card.rank)

    return (
        <div
            className="absolute inset-0 overflow-hidden rounded-[8%/6%] border border-black/40 shadow-[0_2px_6px_rgba(0,0,0,0.5)]"
            style={{ background: "radial-gradient(ellipse at 50% 40%, #f7ead0 0%, #ead3a6 70%, #c9a46c 100%)" }}
        >
            {portrait ? (
                <>
                    {/* Slightly oversized so the slivers of table at the edges of
                        the crop fall outside the card. */}
                    <Image src={portraitSrc(card.rank)} alt="" fill sizes="120px" className="scale-[1.06] object-cover" draggable={false} />
                    {/* Our own index, on parchment, over the portrait's original one:
                        the art comes from one specific card, so its printed suit is
                        wrong for the other three. */}
                    <div
                        className={cn("absolute left-0 top-0 flex w-[36%] flex-col items-center rounded-br-[35%] pb-[6%] pt-[3%] leading-none", color)}
                        style={{ background: "radial-gradient(ellipse at 30% 30%, #f6e8cc 55%, #ead3a6 100%)" }}
                    >
                        <span className="font-serif text-[calc(var(--cw)*0.24)] font-bold tracking-tighter">{rankLabel(card.rank)}</span>
                        <span className="text-[calc(var(--cw)*0.22)]">{glyph}</span>
                    </div>
                    <div
                        className={cn("absolute right-0 top-0 flex w-[38%] justify-center rounded-bl-[40%] pb-[6%] pl-[6%] pt-[3%] leading-none", color)}
                        style={{ background: "radial-gradient(ellipse at 70% 30%, #f6e8cc 55%, #ead3a6 100%)" }}
                    >
                        <span className="text-[calc(var(--cw)*0.24)]">{glyph}</span>
                    </div>
                </>
            ) : (
                <>
                    <div className={cn("absolute left-[6%] top-[3%] flex flex-col items-center leading-none", color)}>
                        <span className="font-serif text-[calc(var(--cw)*0.24)] font-bold tracking-tighter">{rankLabel(card.rank)}</span>
                        <span className="text-[calc(var(--cw)*0.2)]">{glyph}</span>
                    </div>
                    <div
                        className={cn("absolute inset-0 flex items-center justify-center pt-[12%] text-[calc(var(--cw)*0.62)] leading-none", color)}
                        style={{ textShadow: "0 0 1px #8a6a2a, 0 1px 0 #c99a3c" }}
                    >
                        {glyph}
                    </div>
                </>
            )}
        </div>
    )
}

function CardBack() {
    return (
        <div className="absolute inset-0 overflow-hidden rounded-[8%/6%] border border-black/60 bg-[#120a24] shadow-[0_2px_6px_rgba(0,0,0,0.5)]">
            <Image src="/games/solitaire/cards/back.webp" alt="" fill sizes="120px" className="object-cover" draggable={false} />
        </div>
    )
}

function Slot({ children, className }: { children?: React.ReactNode; className?: string }) {
    return (
        <div
            className={cn(
                "absolute inset-0 flex items-center justify-center rounded-[8%/6%] border-2 border-[#c9952f]/80 bg-[#1b1410]/85 text-[calc(var(--cw)*0.42)] text-[#e0a93a] shadow-[inset_0_0_10px_rgba(0,0,0,0.7)]",
                className,
            )}
        >
            {children}
        </div>
    )
}

// ------------------------------------------------------------------ game

interface Drag {
    from: Pile
    index: number
    cards: Card[]
    startX: number
    startY: number
    x: number
    y: number
    offsetX: number
    offsetY: number
    active: boolean
}

function formatTime(seconds: number) {
    const m = Math.floor(seconds / 60)
    const s = seconds % 60
    return `${m}:${String(s).padStart(2, "0")}`
}

export function SolitaireGame() {
    const [drawCount, setDrawCount] = React.useState<1 | 3>(1)
    // Dealt on the client only: a random deal rendered on the server would not
    // match the one the browser then makes.
    const [state, setState] = React.useState<GameState | null>(null)
    const [history, setHistory] = React.useState<GameState[]>([])
    const [drag, setDrag] = React.useState<Drag | null>(null)
    const [hint, setHint] = React.useState<Hint | "draw" | null>(null)
    const [seconds, setSeconds] = React.useState(0)
    const [cw, setCw] = React.useState(96)
    const boardRef = React.useRef<HTMLDivElement>(null)
    const dragRef = React.useRef<Drag | null>(null)
    const stateRef = React.useRef<GameState | null>(null)
    stateRef.current = state

    const won = state ? isWon(state) : false
    const started = !!state && state.moves > 0

    // Full screen on phones from the first move (or the Full screen button).
    // There is nothing to pause: the clock keeps the time either way.
    const stage = useGameStage()
    const enterStage = stage.enter

    const startGame = React.useCallback((seed: number, count: 1 | 3) => {
        setState(deal(seed, count))
        setHistory([])
        setHint(null)
        setSeconds(0)
    }, [])

    React.useEffect(() => startGame(newSeed(), 1), [startGame])

    // Card width from the table's inner width: 7 columns and 6 gaps of 12% of
    // a card. Re-run once the deal exists, because the table is not rendered
    // before it (the placeholder is).
    const dealt = state !== null
    React.useEffect(() => {
        const inner = boardRef.current
        if (!inner) return
        const measure = () => setCw(Math.min(120, Math.floor(inner.clientWidth / 7.72)))
        measure()
        const observer = new ResizeObserver(measure)
        observer.observe(inner)
        return () => observer.disconnect()
    }, [dealt])

    // The clock runs from the first move until the game is won.
    React.useEffect(() => {
        if (!started || won) return
        const id = setInterval(() => setSeconds((s) => s + 1), 1000)
        return () => clearInterval(id)
    }, [started, won])

    const commit = React.useCallback((next: GameState | null) => {
        const current = stateRef.current
        if (!next || !current) return false
        setHistory((h) => [...h.slice(-199), current])
        setState(next)
        setHint(null)
        enterStage()
        return true
    }, [enterStage])

    const undo = React.useCallback(() => {
        setHistory((h) => {
            if (h.length === 0) return h
            setState(h[h.length - 1])
            setHint(null)
            return h.slice(0, -1)
        })
    }, [])

    React.useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
                e.preventDefault()
                undo()
            }
        }
        window.addEventListener("keydown", onKey)
        return () => window.removeEventListener("keydown", onKey)
    }, [undo])

    // Automatic finish: once everything is face up and the stock is spent,
    // play the cards home one at a time so the player sees it happen.
    const [finishing, setFinishing] = React.useState(false)
    React.useEffect(() => {
        if (!finishing || !state) return
        if (isWon(state)) {
            setFinishing(false)
            return
        }
        const id = setTimeout(() => {
            const next = finishStep(state)
            if (next) setState(next)
            else setFinishing(false)
        }, 90)
        return () => clearTimeout(id)
    }, [finishing, state])

    // ---- pointer handling

    const onPointerDown = (e: React.PointerEvent, from: Pile, index: number) => {
        if (!state || e.button !== 0 || finishing) return
        const cards = liftable(state, from, index)
        if (!cards) return
        e.preventDefault()
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
        const d: Drag = {
            from,
            index,
            cards,
            startX: e.clientX,
            startY: e.clientY,
            x: e.clientX,
            y: e.clientY,
            offsetX: e.clientX - rect.left,
            offsetY: e.clientY - rect.top,
            active: false,
        }
        dragRef.current = d
        setDrag(d)
    }

    React.useEffect(() => {
        if (!drag) return
        const onMove = (e: PointerEvent) => {
            const d = dragRef.current
            if (!d) return
            const active = d.active || Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 6
            dragRef.current = { ...d, x: e.clientX, y: e.clientY, active }
            setDrag(dragRef.current)
        }
        const onUp = (e: PointerEvent) => {
            const d = dragRef.current
            dragRef.current = null
            setDrag(null)
            const current = stateRef.current
            if (!d || !current) return
            if (d.active) {
                // Drop on whichever pile is under the pointer. The dragged cards
                // ignore the pointer, so this sees through them.
                const target = document
                    .elementsFromPoint(e.clientX, e.clientY)
                    .map((el) => (el as HTMLElement).dataset?.pile)
                    .find(Boolean)
                if (target) commit(move(current, d.from, d.index, JSON.parse(target) as Pile))
            } else {
                const to = autoTarget(current, d.from, d.index)
                if (to) commit(move(current, d.from, d.index, to))
            }
        }
        window.addEventListener("pointermove", onMove)
        window.addEventListener("pointerup", onUp)
        window.addEventListener("pointercancel", onUp)
        return () => {
            window.removeEventListener("pointermove", onMove)
            window.removeEventListener("pointerup", onUp)
            window.removeEventListener("pointercancel", onUp)
        }
    }, [drag !== null, commit]) // eslint-disable-line react-hooks/exhaustive-deps

    const showHint = () => {
        if (!state) return
        const h = findHint(state)
        setHint(h ?? (state.stock.length || state.waste.length ? "draw" : null))
        setTimeout(() => setHint(null), 1800)
    }

    if (!state) {
        return <div className="mx-auto aspect-[16/10] max-w-5xl animate-pulse rounded-2xl" style={WOOD} />
    }

    const ch = Math.round(cw * 1.4)
    const gap = Math.round(cw * 0.12)
    const downStep = Math.round(ch * 0.1)
    const upStep = Math.round(ch * 0.27)

    const isDragged = (pile: Pile, index: number) =>
        !!drag?.active && pileKey(drag.from) === pileKey(pile) && index >= drag.index
    const isHintSource = (pile: Pile, index: number) =>
        !!hint && hint !== "draw" && pileKey(hint.from) === pileKey(pile) && index >= hint.index
    const isHintTarget = (pile: Pile) => !!hint && hint !== "draw" && pileKey(hint.to) === pileKey(pile)

    const renderCard = (card: Card, pile: Pile, index: number, style: React.CSSProperties) => (
        <div
            key={card.id}
            role={card.faceUp ? "button" : undefined}
            aria-label={card.faceUp ? label(card) : "Face-down card"}
            className={cn(
                "absolute touch-none select-none",
                card.faceUp && "cursor-grab",
                isDragged(pile, index) && "invisible",
                isHintSource(pile, index) && "rounded-lg ring-4 ring-amber-300 ring-offset-0",
            )}
            style={{ width: cw, height: ch, ...style }}
            onPointerDown={card.faceUp ? (e) => onPointerDown(e, pile, index) : undefined}
        >
            {card.faceUp ? <CardFace card={card} /> : <CardBack />}
        </div>
    )

    const tableauHeight = Math.max(
        ch * 2.6,
        ...state.tableau.map((pile) => {
            const firstUp = pile.findIndex((c) => c.faceUp)
            const downs = firstUp < 0 ? pile.length : firstUp
            const ups = pile.length - downs
            return downs * downStep + Math.max(0, ups - 1) * upStep + ch + 8
        }),
    )

    const wasteShown = state.waste.slice(-(state.drawCount === 3 ? 3 : 1))
    const wastePile: Pile = { kind: "waste" }

    return (
        <GameStage stage={stage} title="Kane's Solitaire" background="radial-gradient(ellipse at top, #1d2240 0%, #050505 65%)" scroll>
        <div className="mx-auto max-w-5xl" style={{ ["--cw" as string]: `${cw}px` }}>
            {/* Stats */}
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                <div className="flex gap-4 font-semibold text-amber-200/90">
                    <span>Score {state.score}</span>
                    <span>Moves {state.moves}</span>
                    <span>Time {formatTime(seconds)}</span>
                </div>
                <div className="flex items-center gap-2">
                {!stage.immersive && (
                    <button
                        type="button"
                        onClick={enterStage}
                        aria-label="Play full screen"
                        className="hidden items-center gap-1 rounded border border-amber-700 bg-[#2a1a10] px-2 py-1 text-amber-100 pointer-coarse:flex max-md:flex"
                    >
                        <Maximize2 className="size-4" aria-hidden="true" />
                        Full screen
                    </button>
                )}
                <label className="flex items-center gap-2 text-amber-100/80">
                    <span>Draw</span>
                    <select
                        value={drawCount}
                        onChange={(e) => {
                            const count = Number(e.target.value) as 1 | 3
                            setDrawCount(count)
                            startGame(newSeed(), count)
                        }}
                        className="rounded border border-amber-700 bg-[#2a1a10] px-2 py-1 text-amber-100"
                    >
                        <option value={1}>1 card</option>
                        <option value={3}>3 cards</option>
                    </select>
                </label>
                </div>
            </div>

            <div
                className="relative rounded-2xl border-4 border-[#2a170c] p-3 shadow-[0_10px_40px_rgba(0,0,0,0.7),inset_0_0_60px_rgba(0,0,0,0.6)] sm:p-5"
                style={WOOD}
            >
                <div ref={boardRef}>
                {/* Top row: stock, waste, gap, four foundations */}
                <div className="flex" style={{ gap, height: ch, marginBottom: gap * 2 }}>
                    <button
                        type="button"
                        aria-label={state.stock.length ? "Draw from the deck" : "Turn the waste back over"}
                        onClick={() => commit(draw(state))}
                        className={cn("relative shrink-0 rounded-lg", hint === "draw" && "ring-4 ring-amber-300")}
                        style={{ width: cw, height: ch }}
                    >
                        {state.stock.length ? (
                            <>
                                {state.stock.length > 1 && <div className="absolute inset-0 translate-x-[3px] translate-y-[3px]"><CardBack /></div>}
                                <CardBack />
                            </>
                        ) : (
                            <Slot className="text-[calc(var(--cw)*0.3)]">↻</Slot>
                        )}
                    </button>

                    <div className="relative shrink-0" style={{ width: cw + (state.drawCount === 3 ? cw * 0.5 : 0), height: ch }}>
                        {wasteShown.map((card, i) => {
                            const index = state.waste.length - wasteShown.length + i
                            const topCard = i === wasteShown.length - 1
                            return renderCard(card, wastePile, topCard ? index : -1, { left: i * cw * 0.25, zIndex: i })
                        })}
                    </div>

                    <div className="flex-1" />

                    {SUITS.map((suit) => {
                        const pile: Pile = { kind: "foundation", suit }
                        const cards = state.foundations[suit]
                        const shown = cards.slice(-2)
                        return (
                            <div
                                key={suit}
                                data-pile={JSON.stringify(pile)}
                                aria-label={`${SUIT_NAME[suit]} foundation`}
                                className={cn("relative shrink-0 rounded-lg", isHintTarget(pile) && "ring-4 ring-amber-300")}
                                style={{ width: cw, height: ch }}
                            >
                                <Slot>{SUIT_GLYPH[suit]}</Slot>
                                {shown.map((card, i) => renderCard(card, pile, cards.length - shown.length + i, { left: 0, top: 0 }))}
                            </div>
                        )
                    })}
                </div>

                {/* Seven columns */}
                <div className="flex justify-between" style={{ gap, minHeight: tableauHeight }}>
                    {state.tableau.map((cards, col) => {
                        const pile: Pile = { kind: "tableau", index: col }
                        let y = 0
                        return (
                            <div
                                key={col}
                                data-pile={JSON.stringify(pile)}
                                className={cn("relative shrink-0 rounded-lg", isHintTarget(pile) && "ring-4 ring-amber-300")}
                                style={{ width: cw, minHeight: tableauHeight }}
                            >
                                <div className="absolute left-0 top-0 opacity-40" style={{ width: cw, height: ch }}>
                                    <Slot />
                                </div>
                                {cards.map((card, i) => {
                                    const top = y
                                    y += card.faceUp ? upStep : downStep
                                    return renderCard(card, pile, i, { top, zIndex: i })
                                })}
                            </div>
                        )
                    })}
                </div>

                </div>

                {won && (
                    <div className="absolute inset-0 z-[60] flex flex-col items-center justify-center gap-4 rounded-2xl bg-black/70 p-6 text-center">
                        <p className="font-display text-6xl uppercase tracking-wider text-amber-300 [text-shadow:0_0_20px_rgba(251,191,36,0.6)]">You win!</p>
                        <p className="text-amber-100">
                            Score {state.score} · {state.moves} moves · {formatTime(seconds)}
                        </p>
                        <Plaque onClick={() => startGame(newSeed(), drawCount)}>New game</Plaque>
                    </div>
                )}
            </div>

            {/* Plaques, as in the mockup */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <Plaque onClick={() => startGame(newSeed(), drawCount)}>New game</Plaque>
                <Plaque onClick={() => startGame(state.seed, state.drawCount)}>Restart</Plaque>
                <Plaque onClick={undo} disabled={history.length === 0}>Undo</Plaque>
                <Plaque onClick={showHint} disabled={won}>Hint</Plaque>
                {canFinish(state) && !finishing && <Plaque onClick={() => setFinishing(true)}>Finish</Plaque>}
            </div>

            {/* Cards being dragged follow the pointer, above everything. */}
            {drag?.active && (
                <div
                    className="pointer-events-none fixed z-[100]"
                    style={{ left: drag.x - drag.offsetX, top: drag.y - drag.offsetY, width: cw }}
                >
                    {drag.cards.map((card, i) => (
                        <div key={card.id} className="absolute drop-shadow-2xl" style={{ top: i * upStep, width: cw, height: ch }}>
                            <CardFace card={card} />
                        </div>
                    ))}
                </div>
            )}
        </div>
        </GameStage>
    )
}

function Plaque({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            className="rounded-lg border-2 border-[#c9952f] bg-gradient-to-b from-[#3a2617] to-[#1e130b] px-5 py-2 font-serif text-sm font-bold uppercase tracking-wide text-[#f3dfb5] shadow-[0_3px_8px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,220,160,0.25)] transition hover:brightness-125 disabled:opacity-40 disabled:hover:brightness-100 sm:text-base"
        >
            {children}
        </button>
    )
}

/** The logo from the concept art, for the page header. */
export function SolitaireLogo({ className }: { className?: string }) {
    return (
        <Image
            src="/games/solitaire/logo.webp"
            alt="Kane's Solitaire"
            width={500}
            height={196}
            className={className}
            // The crop carries a patch of the mockup's night sky; fade its edges
            // into the page rather than showing a hard rectangle.
            style={{ maskImage: "radial-gradient(ellipse 62% 64% at 50% 50%, #000 70%, transparent 100%)" }}
            priority
        />
    )
}
