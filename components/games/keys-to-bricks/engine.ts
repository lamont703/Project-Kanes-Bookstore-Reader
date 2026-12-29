/**
 * Kane's Keys to Bricks — falling-block rules, with no drawing and no DOM.
 *
 * The 12 pieces follow the client's design sheet
 * (design/games/block-puzzle/IMG_0358.png), with KD's corrections of December
 * 2026: the H-block is seven squares forming an H, the P-block five squares
 * forming a P, and the W-block five squares forming a staircase. Every square
 * in a piece meets its neighbour along an edge. Change a shape in PIECES and
 * nothing else moves.
 *
 * Time comes in from outside through `tick(state, ms)`, so the rules can be
 * stepped deterministically by a test as easily as by the animation loop.
 */

export const WIDTH = 10
export const HEIGHT = 20
/** Rows above the visible field where pieces appear. */
const HIDDEN = 3

export type PieceName = "I" | "O" | "T" | "S" | "Z" | "L" | "J" | "C" | "U" | "P" | "H" | "W"

/** Cells as [x, y] inside a square box of side `size`. */
interface Shape {
    size: number
    cells: [number, number][]
}

export const PIECES: Record<PieceName, Shape> = {
    I: { size: 4, cells: [[0, 1], [1, 1], [2, 1], [3, 1]] },
    O: { size: 2, cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },
    T: { size: 3, cells: [[0, 0], [1, 0], [2, 0], [1, 1]] },
    S: { size: 3, cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
    Z: { size: 3, cells: [[0, 0], [1, 0], [1, 1], [2, 1]] },
    // L and J as labelled on the sheet (the reverse of the usual names).
    L: { size: 3, cells: [[0, 0], [0, 1], [1, 1], [2, 1]] },
    J: { size: 3, cells: [[2, 0], [0, 1], [1, 1], [2, 1]] },
    C: { size: 3, cells: [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]] },
    U: { size: 3, cells: [[0, 0], [2, 0], [0, 1], [1, 1], [2, 1]] },
    P: { size: 3, cells: [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2]] },
    H: { size: 3, cells: [[0, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [2, 2]] },
    W: { size: 3, cells: [[0, 0], [0, 1], [1, 1], [1, 2], [2, 2]] },
}
export const PIECE_NAMES = Object.keys(PIECES) as PieceName[]

export interface Active {
    name: PieceName
    /** Cells relative to (x, y), already rotated. */
    cells: [number, number][]
    x: number
    y: number
}

export type Phase = "title" | "playing" | "paused" | "gameover"

export interface GameState {
    phase: Phase
    /** board[y][x]: the piece that left a block there, or null. Includes the hidden rows. */
    board: (PieceName | null)[][]
    active: Active | null
    queue: PieceName[]
    bag: PieceName[]
    hold: PieceName | null
    holdUsed: boolean
    score: number
    highScore: number
    lines: number
    level: number
    /** Time since the piece last fell a row. */
    fallTimer: number
    /** Time the piece has been resting on something. */
    lockTimer: number
    /** Moves made while resting; capped so a piece cannot be kept alive forever. */
    lockResets: number
    /** Rows cleared by the last lock, for the flash effect and sound. */
    lastClear: number[]
    events: ("move" | "rotate" | "lock" | "clear" | "levelup" | "harddrop" | "hold" | "gameover")[]
}

const LOCK_DELAY = 500
const MAX_LOCK_RESETS = 15

/** Milliseconds per row of fall at a level. */
export function fallMs(level: number): number {
    return Math.max(50, Math.round(800 * Math.pow(0.84, level - 1)))
}

function emptyBoard(): (PieceName | null)[][] {
    return Array.from({ length: HEIGHT + HIDDEN }, () => Array<PieceName | null>(WIDTH).fill(null))
}

/** Every piece once, in random order, then again: no long droughts of one shape. */
function refillBag(): PieceName[] {
    const bag = [...PIECE_NAMES]
    for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[bag[i], bag[j]] = [bag[j], bag[i]]
    }
    return bag
}

function nextFromBag(state: GameState): PieceName {
    if (state.bag.length === 0) state.bag = refillBag()
    return state.bag.shift()!
}

export function newGame(highScore: number): GameState {
    return {
        phase: "title",
        board: emptyBoard(),
        active: null,
        queue: [],
        bag: [],
        hold: null,
        holdUsed: false,
        score: 0,
        highScore,
        lines: 0,
        level: 1,
        fallTimer: 0,
        lockTimer: 0,
        lockResets: 0,
        lastClear: [],
        events: [],
    }
}

export function start(state: GameState): GameState {
    const s = newGame(state.highScore)
    s.phase = "playing"
    while (s.queue.length < 3) s.queue.push(nextFromBag(s))
    spawn(s, takeNext(s))
    return s
}

function takeNext(state: GameState): PieceName {
    const name = state.queue.shift()!
    state.queue.push(nextFromBag(state))
    return name
}

// ------------------------------------------------------------- collision

function fits(state: GameState, cells: [number, number][], x: number, y: number): boolean {
    return cells.every(([cx, cy]) => {
        const bx = x + cx
        const by = y + cy
        return bx >= 0 && bx < WIDTH && by >= 0 && by < HEIGHT + HIDDEN && state.board[by][bx] === null
    })
}

function spawn(state: GameState, name: PieceName): void {
    const shape = PIECES[name]
    const piece: Active = {
        name,
        cells: shape.cells.map(([x, y]) => [x, y]),
        x: Math.floor((WIDTH - shape.size) / 2),
        // Bottom of the piece just above the top visible row.
        y: HIDDEN - 1 - Math.max(...shape.cells.map(([, y]) => y)),
    }
    state.fallTimer = 0
    state.lockTimer = 0
    state.lockResets = 0
    if (!fits(state, piece.cells, piece.x, piece.y)) {
        state.active = null
        state.phase = "gameover"
        state.events.push("gameover")
        return
    }
    state.active = piece
}

const resting = (state: GameState) => !!state.active && !fits(state, state.active.cells, state.active.x, state.active.y + 1)

/** A successful move while resting buys the piece a little more time. */
function touchLock(state: GameState) {
    if (resting(state) && state.lockResets < MAX_LOCK_RESETS) {
        state.lockTimer = 0
        state.lockResets++
    }
}

// --------------------------------------------------------------- actions

export function shift(state: GameState, dx: number): boolean {
    const a = state.active
    if (state.phase !== "playing" || !a || !fits(state, a.cells, a.x + dx, a.y)) return false
    a.x += dx
    state.events.push("move")
    touchLock(state)
    return true
}

/**
 * Turn the piece a quarter (dir 1 = clockwise, -1 = anticlockwise) about its
 * box. If it does not fit where it is, try nudging it sideways or up — so a
 * piece against a wall or the stack still turns, as players expect.
 */
export function rotate(state: GameState, dir: 1 | -1): boolean {
    const a = state.active
    if (state.phase !== "playing" || !a || a.name === "O") return false
    const n = PIECES[a.name].size
    const cells = a.cells.map(([x, y]): [number, number] => (dir === 1 ? [n - 1 - y, x] : [y, n - 1 - x]))
    for (const [kx, ky] of [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, -1], [-1, -1], [1, -1]]) {
        if (fits(state, cells, a.x + kx, a.y + ky)) {
            a.cells = cells
            a.x += kx
            a.y += ky
            state.events.push("rotate")
            touchLock(state)
            return true
        }
    }
    return false
}

/** Soft drop: one row down, one point. */
export function softDrop(state: GameState): boolean {
    const a = state.active
    if (state.phase !== "playing" || !a || !fits(state, a.cells, a.x, a.y + 1)) return false
    a.y++
    state.fallTimer = 0
    addScore(state, 1)
    return true
}

/** Hard drop: straight to the bottom and lock, two points a row. */
export function hardDrop(state: GameState): void {
    const a = state.active
    if (state.phase !== "playing" || !a) return
    let rows = 0
    while (fits(state, a.cells, a.x, a.y + 1)) {
        a.y++
        rows++
    }
    addScore(state, rows * 2)
    state.events.push("harddrop")
    lock(state)
}

/** Swap the falling piece with the held one. Once per piece. */
export function holdPiece(state: GameState): void {
    const a = state.active
    if (state.phase !== "playing" || !a || state.holdUsed) return
    const held = state.hold
    state.hold = a.name
    state.holdUsed = true
    state.events.push("hold")
    spawn(state, held ?? takeNext(state))
}

export function togglePause(state: GameState): void {
    if (state.phase === "playing") state.phase = "paused"
    else if (state.phase === "paused") state.phase = "playing"
}

/** Where the piece would land: the outline drawn under it. */
export function ghostY(state: GameState): number | null {
    const a = state.active
    if (!a) return null
    let y = a.y
    while (fits(state, a.cells, a.x, y + 1)) y++
    return y
}

function addScore(state: GameState, points: number) {
    state.score += points
    if (state.score > state.highScore) state.highScore = state.score
}

const LINE_POINTS = [0, 100, 300, 500, 800]

function lock(state: GameState): void {
    const a = state.active
    if (!a) return
    for (const [cx, cy] of a.cells) state.board[a.y + cy][a.x + cx] = a.name
    state.active = null
    state.events.push("lock")

    // A piece that comes to rest entirely in the hidden rows is a loss.
    if (a.cells.every(([, cy]) => a.y + cy < HIDDEN)) {
        state.phase = "gameover"
        state.events.push("gameover")
        return
    }

    const full: number[] = []
    state.board.forEach((row, y) => {
        if (row.every((c) => c !== null)) full.push(y)
    })
    state.lastClear = full
    if (full.length > 0) {
        state.board = state.board.filter((_, y) => !full.includes(y))
        while (state.board.length < HEIGHT + HIDDEN) state.board.unshift(Array<PieceName | null>(WIDTH).fill(null))
        state.lines += full.length
        addScore(state, LINE_POINTS[Math.min(full.length, 4)] * state.level)
        state.events.push("clear")
        const level = Math.floor(state.lines / 10) + 1
        if (level > state.level) {
            state.level = level
            state.events.push("levelup")
        }
    }

    state.holdUsed = false
    spawn(state, takeNext(state))
}

/** Advance the clock by `ms`: gravity, then the lock delay once the piece is resting. */
export function tick(state: GameState, ms: number): void {
    if (state.phase !== "playing" || !state.active) return
    if (resting(state)) {
        state.lockTimer += ms
        if (state.lockTimer >= LOCK_DELAY) lock(state)
        return
    }
    state.lockTimer = 0
    state.fallTimer += ms
    const interval = fallMs(state.level)
    while (state.fallTimer >= interval && state.active && !resting(state)) {
        state.fallTimer -= interval
        state.active.y++
    }
}

export const VISIBLE_FROM = HIDDEN
