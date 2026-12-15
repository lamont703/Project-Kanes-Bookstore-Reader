/**
 * Kane's Solitaire — Klondike rules, with no drawing and no DOM.
 *
 * Every action returns a NEW state rather than changing the old one, so undo
 * is just keeping the previous states in a list (see the component).
 *
 * Scoring follows the long-standing Windows "standard" scoring that most
 * players know: +5 waste to column, +10 to a foundation, +5 for turning a
 * card over, -15 for taking a card back off a foundation.
 */

export type Suit = "S" | "H" | "D" | "C"
export const SUITS: Suit[] = ["S", "H", "D", "C"]

export interface Card {
    id: string
    suit: Suit
    /** 1 = Ace … 11 = Jack, 12 = Queen, 13 = King. */
    rank: number
    faceUp: boolean
}

export type Pile =
    | { kind: "waste" }
    | { kind: "foundation"; suit: Suit }
    | { kind: "tableau"; index: number }

export interface GameState {
    stock: Card[]
    waste: Card[]
    foundations: Record<Suit, Card[]>
    tableau: Card[][]
    drawCount: 1 | 3
    moves: number
    score: number
    /** Seed the deal came from, so Restart can deal the same game again. */
    seed: number
}

export const isRed = (s: Suit) => s === "H" || s === "D"

const RANK_LABELS = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"]
export const rankLabel = (rank: number) => RANK_LABELS[rank]

/** Seeded shuffle (mulberry32 + Fisher–Yates): the same seed always gives the same deal. */
function shuffled<T>(list: T[], seed: number): T[] {
    let a = seed >>> 0
    const rand = () => {
        a = (a + 0x6d2b79f5) >>> 0
        let t = a
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    const out = [...list]
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1))
        ;[out[i], out[j]] = [out[j], out[i]]
    }
    return out
}

export function deal(seed: number, drawCount: 1 | 3): GameState {
    const deck: Card[] = []
    for (const suit of SUITS) for (let rank = 1; rank <= 13; rank++) deck.push({ id: `${suit}${rank}`, suit, rank, faceUp: false })
    const cards = shuffled(deck, seed)

    // Seven columns of 1–7 cards, only the last one in each turned up.
    const tableau: Card[][] = []
    let next = 0
    for (let col = 0; col < 7; col++) {
        const pile = cards.slice(next, next + col + 1).map((c, i) => ({ ...c, faceUp: i === col }))
        next += col + 1
        tableau.push(pile)
    }

    return {
        stock: cards.slice(next),
        waste: [],
        foundations: { S: [], H: [], D: [], C: [] },
        tableau,
        drawCount,
        moves: 0,
        score: 0,
        seed,
    }
}

export const newSeed = () => Math.floor(Math.random() * 2 ** 31)

// -------------------------------------------------------------- reading

const top = <T,>(list: T[]): T | undefined => list[list.length - 1]

export function pileCards(state: GameState, pile: Pile): Card[] {
    if (pile.kind === "waste") return state.waste
    if (pile.kind === "foundation") return state.foundations[pile.suit]
    return state.tableau[pile.index]
}

/** The cards a pick-up at `index` would lift, or null if that is not allowed. */
export function liftable(state: GameState, pile: Pile, index: number): Card[] | null {
    const cards = pileCards(state, pile)
    if (index < 0 || index >= cards.length) return null
    // Only the top card of the waste or a foundation moves.
    if (pile.kind !== "tableau") return index === cards.length - 1 ? [cards[index]] : null
    // In a column, any face-up card moves along with everything on top of it.
    return cards[index].faceUp ? cards.slice(index) : null
}

export function canPlace(state: GameState, cards: Card[], to: Pile): boolean {
    const first = cards[0]
    if (!first) return false
    if (to.kind === "waste") return false
    if (to.kind === "foundation") {
        if (cards.length !== 1 || first.suit !== to.suit) return false
        return first.rank === state.foundations[to.suit].length + 1
    }
    const target = top(state.tableau[to.index])
    if (!target) return first.rank === 13
    return target.faceUp && isRed(target.suit) !== isRed(first.suit) && target.rank === first.rank + 1
}

const samePile = (a: Pile, b: Pile) =>
    a.kind === b.kind &&
    (a.kind !== "foundation" || a.suit === (b as typeof a).suit) &&
    (a.kind !== "tableau" || a.index === (b as typeof a).index)

// ------------------------------------------------------------- actions

function clone(state: GameState): GameState {
    return {
        ...state,
        stock: [...state.stock],
        waste: [...state.waste],
        foundations: { S: [...state.foundations.S], H: [...state.foundations.H], D: [...state.foundations.D], C: [...state.foundations.C] },
        tableau: state.tableau.map((p) => [...p]),
    }
}

/** Turn cards from the stock, or turn the waste back over when the stock is empty. */
export function draw(state: GameState): GameState | null {
    if (state.stock.length === 0 && state.waste.length === 0) return null
    const next = clone(state)
    if (next.stock.length === 0) {
        next.stock = next.waste.reverse().map((c) => ({ ...c, faceUp: false }))
        next.waste = []
    } else {
        const turned = next.stock.splice(-next.drawCount).reverse().map((c) => ({ ...c, faceUp: true }))
        next.waste.push(...turned)
    }
    next.moves++
    return next
}

/** Move the cards from `index` up in `from` onto `to`. Null when the move is not legal. */
export function move(state: GameState, from: Pile, index: number, to: Pile): GameState | null {
    if (samePile(from, to)) return null
    const cards = liftable(state, from, index)
    if (!cards || !canPlace(state, cards, to)) return null

    const next = clone(state)
    pileCards(next, from).splice(index)
    pileCards(next, to).push(...cards)
    next.moves++

    if (to.kind === "foundation") next.score += from.kind === "foundation" ? 0 : 10
    if (from.kind === "waste" && to.kind === "tableau") next.score += 5
    if (from.kind === "foundation" && to.kind === "tableau") next.score = Math.max(0, next.score - 15)

    // Turn over the card that was underneath.
    if (from.kind === "tableau") {
        const pile = next.tableau[from.index]
        const under = top(pile)
        if (under && !under.faceUp) {
            pile[pile.length - 1] = { ...under, faceUp: true }
            next.score += 5
        }
    }
    return next
}

/**
 * Where a tap on a card sends it: home to its foundation if it can go, else the
 * first column that takes it. A King already at the bottom of a column is not
 * shuffled to another empty column — that would be a pointless move.
 */
export function autoTarget(state: GameState, from: Pile, index: number): Pile | null {
    const cards = liftable(state, from, index)
    if (!cards) return null
    if (cards.length === 1) {
        const home: Pile = { kind: "foundation", suit: cards[0].suit }
        if (!samePile(from, home) && canPlace(state, cards, home)) return home
    }
    const columns = state.tableau.map((_, i): Pile => ({ kind: "tableau", index: i }))
    const filled = columns.filter((p) => !samePile(p, from) && state.tableau[(p as { index: number }).index].length > 0)
    for (const p of filled) if (canPlace(state, cards, p)) return p
    const kingAlreadyBottom = from.kind === "tableau" && index === 0
    if (!kingAlreadyBottom) {
        for (const p of columns) if (!samePile(p, from) && state.tableau[(p as { index: number }).index].length === 0 && canPlace(state, cards, p)) return p
    }
    return null
}

export interface Hint {
    from: Pile
    index: number
    to: Pile
}

/**
 * A useful move, or null (then the hint is "draw a card"). In order of
 * preference: anything to a foundation, a column move that uncovers a hidden
 * card, a King into an empty column that frees a hidden card, the waste card
 * onto a column.
 */
export function hint(state: GameState): Hint | null {
    const sources: { from: Pile; index: number }[] = []
    if (state.waste.length) sources.push({ from: { kind: "waste" }, index: state.waste.length - 1 })
    state.tableau.forEach((pile, i) => {
        const firstUp = pile.findIndex((c) => c.faceUp)
        if (firstUp >= 0) for (let k = firstUp; k < pile.length; k++) sources.push({ from: { kind: "tableau", index: i }, index: k })
    })

    // 1. Foundations.
    for (const s of sources) {
        const cards = liftable(state, s.from, s.index)!
        if (cards.length !== 1) continue
        const to: Pile = { kind: "foundation", suit: cards[0].suit }
        if (canPlace(state, cards, to)) return { ...s, to }
    }
    // 2–3. Column moves that uncover something.
    for (const s of sources) {
        if (s.from.kind !== "tableau") continue
        const pile = state.tableau[s.from.index]
        const uncovers = s.index > 0 && !pile[s.index - 1].faceUp
        if (!uncovers) continue
        const cards = liftable(state, s.from, s.index)!
        for (let i = 0; i < 7; i++) {
            const to: Pile = { kind: "tableau", index: i }
            if (i !== s.from.index && canPlace(state, cards, to)) return { ...s, to }
        }
    }
    // 4. Waste onto a column.
    if (state.waste.length) {
        const s = sources[0]
        const cards = liftable(state, s.from, s.index)!
        for (let i = 0; i < 7; i++) {
            const to: Pile = { kind: "tableau", index: i }
            if (canPlace(state, cards, to)) return { ...s, to }
        }
    }
    return null
}

export const isWon = (state: GameState) => SUITS.every((s) => state.foundations[s].length === 13)

/** Every card is visible and the stock is spent: the rest can be played home automatically. */
export const canFinish = (state: GameState) =>
    !isWon(state) && state.stock.length === 0 && state.waste.length === 0 && state.tableau.every((p) => p.every((c) => c.faceUp))

/** One step of the automatic finish: the lowest card that can go home, goes home. */
export function finishStep(state: GameState): GameState | null {
    let best: { from: Pile; index: number; rank: number } | null = null
    state.tableau.forEach((pile, i) => {
        const card = top(pile)
        if (card && canPlace(state, [card], { kind: "foundation", suit: card.suit }) && (!best || card.rank < best.rank)) {
            best = { from: { kind: "tableau", index: i }, index: pile.length - 1, rank: card.rank }
        }
    })
    if (!best) return null
    const b = best as { from: Pile; index: number; rank: number }
    const card = state.tableau[(b.from as { index: number }).index][b.index]
    return move(state, b.from, b.index, { kind: "foundation", suit: card.suit })
}
