/**
 * Kane's Snaked Out — game rules, with no drawing and no DOM.
 *
 * The board is a grid and the snake moves one cell per tick, classic arcade
 * style (the default offered to the client; the concept art's smooth snake is
 * still an open question). Everything here is a pure function of the state,
 * apart from Math.random for spawning, so the rules can be read top to bottom
 * in `step`.
 *
 * Ways to lose a life: eat Kane, hit the edge of the field, or bite your own
 * tail. Ways to change length: humans (+1), Kane's growing children (+3, but
 * they run off if you are slow) and his shrinking children (−3, never below
 * the minimum length).
 */

import { CHARACTERS, ROLE_RULES, type Character, type Role } from "./characters"

export const COLS = 17
export const ROWS = 19

const START_LENGTH = 4
const MIN_LENGTH = 3
const START_LIVES = 3
const EXTRA_LIFE_EVERY = 10_000
/** Eats (of humans or growing children) needed to clear a level. */
const EATS_PER_LEVEL = 8
/** How long a growing child stays on the field before running off, in ticks. */
const CHILD_LIFETIME = 70
/** Ticks the "ready" pause lasts after a life is lost. */
const READY_TICKS = 8

export type Dir = "up" | "down" | "left" | "right"
export type Phase = "title" | "ready" | "playing" | "paused" | "gameover"

export interface Point {
    x: number
    y: number
}

export interface Token extends Point {
    key: number
    character: Character
    /** Tick on which a growing child runs off. Undefined for everyone else. */
    expiresAt?: number
}

export interface Popup extends Point {
    key: number
    text: string
    color: string
    /** Tick it was created on; the renderer fades it over ~10 ticks. */
    born: number
}

/** Things that happened this tick, for sound effects. */
export type GameEvent = "eat" | "grow" | "shrink" | "kane" | "crash" | "levelup" | "extralife" | "gameover"

export interface GameState {
    phase: Phase
    tick: number
    snake: Point[]
    dir: Dir
    /** Turns the player pressed that have not been applied yet (max 2). */
    queue: Dir[]
    /** Segments still to add; negative means segments still to remove. */
    pendingGrow: number
    tokens: Token[]
    popups: Popup[]
    score: number
    highScore: number
    lives: number
    level: number
    eatenThisLevel: number
    nextExtraLife: number
    readyUntil: number
    nextKey: number
    events: GameEvent[]
}

const OPPOSITE: Record<Dir, Dir> = { up: "down", down: "up", left: "right", right: "left" }
const DELTA: Record<Dir, Point> = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } }

const SLOWEST_MS = 220
const FASTEST_MS = 65
/** Share of the remaining slowness kept per level: lower speeds up sooner. */
const SPEED_CURVE = 0.82

/**
 * Milliseconds per tick. KD (Dec 2026) asked for a slow start that speeds up
 * gradually, so every eat makes the snake a touch faster instead of the speed
 * jumping at each level, and it eases towards the top speed without passing it.
 */
export function tickMs(level: number, eatenThisLevel: number): number {
    const levelsPlayed = level - 1 + eatenThisLevel / EATS_PER_LEVEL
    return FASTEST_MS + (SLOWEST_MS - FASTEST_MS) * SPEED_CURVE ** levelsPlayed
}

function startingSnake(): Point[] {
    const y = Math.floor(ROWS / 2)
    const x = Math.floor(COLS / 2) - 2
    return Array.from({ length: START_LENGTH }, (_, i) => ({ x: x - i, y }))
}

export function newGame(highScore: number): GameState {
    return {
        phase: "title",
        tick: 0,
        snake: startingSnake(),
        dir: "right",
        queue: [],
        pendingGrow: 0,
        tokens: [],
        popups: [],
        score: 0,
        highScore,
        lives: START_LIVES,
        level: 1,
        eatenThisLevel: 0,
        nextExtraLife: EXTRA_LIFE_EVERY,
        readyUntil: 0,
        nextKey: 1,
        events: [],
    }
}

/** Start (or restart) play from the title or game-over screen. */
export function start(state: GameState): GameState {
    const fresh = newGame(state.highScore)
    fresh.phase = "ready"
    fresh.readyUntil = READY_TICKS
    fillField(fresh)
    return fresh
}

export function togglePause(state: GameState): void {
    if (state.phase === "playing") state.phase = "paused"
    else if (state.phase === "paused") state.phase = "playing"
}

/** Queue a turn. Reversing straight into your own neck is ignored. */
export function turn(state: GameState, dir: Dir): void {
    const last = state.queue[state.queue.length - 1] ?? state.dir
    if (dir === last || dir === OPPOSITE[last] || state.queue.length >= 2) return
    state.queue.push(dir)
    // Steering during the ready pause starts play immediately.
    if (state.phase === "ready") state.phase = "playing"
}

// --------------------------------------------------------------- spawning

const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y

function pick<T>(list: T[]): T {
    return list[Math.floor(Math.random() * list.length)]
}

/**
 * A free cell for a new token: not on the snake, not touching another token
 * (so the enlarged faces never overlap), and not right in front of the head.
 */
function freeCell(state: GameState): Point | null {
    const head = state.snake[0]
    for (let attempt = 0; attempt < 200; attempt++) {
        const p = { x: Math.floor(Math.random() * COLS), y: Math.floor(Math.random() * ROWS) }
        if (state.snake.some((s) => same(s, p))) continue
        if (state.tokens.some((t) => Math.abs(t.x - p.x) <= 1 && Math.abs(t.y - p.y) <= 1)) continue
        if (Math.abs(head.x - p.x) + Math.abs(head.y - p.y) < 4) continue
        return p
    }
    return null
}

function spawn(state: GameState, role: Role): void {
    const cell = freeCell(state)
    if (!cell) return
    const onField = new Set(state.tokens.map((t) => t.character.id))
    const pool = CHARACTERS.filter((c) => c.role === role && !onField.has(c.id))
    if (pool.length === 0) return
    state.tokens.push({
        ...cell,
        key: state.nextKey++,
        character: pick(pool),
        expiresAt: role === "grow" ? state.tick + CHILD_LIFETIME : undefined,
    })
}

const countOf = (state: GameState, role: Role) => state.tokens.filter((t) => t.character.role === role).length

/**
 * Targets per role on the field at the current level: more of Kane's children
 * appear as the levels go up, and Kane starts wandering from level 3.
 */
function targets(level: number): Record<Role, number> {
    return {
        person: 3,
        grow: Math.min(1 + Math.floor(level / 3), 3),
        shrink: Math.min(1 + Math.floor(level / 2), 5),
        kane: level >= 5 ? 2 : 1,
    }
}

/** Top the field up. Growing children trickle in at random rather than all at once. */
function fillField(state: GameState): void {
    const want = targets(state.level)
    for (const role of ["kane", "person", "shrink"] as Role[]) {
        while (countOf(state, role) < want[role]) {
            const before = state.tokens.length
            spawn(state, role)
            if (state.tokens.length === before) break
        }
    }
    if (countOf(state, "grow") < want.grow && (state.tokens.length === 0 || Math.random() < 1 / 25)) {
        spawn(state, "grow")
    }
}

// ------------------------------------------------------------------ rules

function popup(state: GameState, at: Point, text: string, color: string): void {
    state.popups.push({ ...at, key: state.nextKey++, text, color, born: state.tick })
}

function addScore(state: GameState, points: number): void {
    state.score += points
    if (state.score > state.highScore) state.highScore = state.score
    while (state.score >= state.nextExtraLife) {
        state.lives++
        state.nextExtraLife += EXTRA_LIFE_EVERY
        state.events.push("extralife")
        popup(state, state.snake[0], "1UP!", "#7CFF4F")
    }
}

function loseLife(state: GameState, at: Point, cause: GameEvent): void {
    state.events.push(cause)
    state.lives--
    popup(state, at, cause === "kane" ? "KANE GOT YOU!" : "OUCH!", "#ff3b3b")
    if (state.lives <= 0) {
        state.phase = "gameover"
        state.events.push("gameover")
        return
    }
    // Back to the middle, facing right, same level and score.
    state.snake = startingSnake()
    state.dir = "right"
    state.queue = []
    state.pendingGrow = 0
    // Clear anything sitting on or right in front of the new snake.
    state.tokens = state.tokens.filter(
        (t) => !(Math.abs(t.y - state.snake[0].y) <= 1 && t.x >= state.snake[START_LENGTH - 1].x - 1 && t.x <= state.snake[0].x + 4),
    )
    state.phase = "ready"
    state.readyUntil = state.tick + READY_TICKS
}

/** Advance one tick. Mutates `state`; the caller reads `state.events` afterwards. */
export function step(state: GameState): void {
    state.events = []
    // The clock stops while paused, so a growing child's timer does not run out
    // behind the pause screen.
    if (state.phase === "paused" || state.phase === "title" || state.phase === "gameover") return
    state.tick++
    state.popups = state.popups.filter((p) => state.tick - p.born < 12)

    if (state.phase === "ready") {
        if (state.tick >= state.readyUntil) state.phase = "playing"
        return
    }
    if (state.phase !== "playing") return

    // Children who were not caught in time run off.
    state.tokens = state.tokens.filter((t) => t.expiresAt === undefined || t.expiresAt > state.tick)

    // From level 3, Kane wanders. He will not walk onto the snake: being
    // caught is something the player does, not something that happens to them.
    if (state.level >= 3 && state.tick % Math.max(2, 6 - Math.floor(state.level / 2)) === 0) {
        for (const kane of state.tokens.filter((t) => t.character.role === "kane")) {
            const options = (Object.values(DELTA) as Point[])
                .map((d) => ({ x: kane.x + d.x, y: kane.y + d.y }))
                .filter(
                    (p) =>
                        p.x >= 0 && p.y >= 0 && p.x < COLS && p.y < ROWS &&
                        !state.snake.some((s) => same(s, p)) &&
                        !state.tokens.some((t) => t !== kane && same(t, p)),
                )
            if (options.length > 0) Object.assign(kane, pick(options))
        }
    }

    if (state.queue.length > 0) state.dir = state.queue.shift()!
    const d = DELTA[state.dir]
    const head = { x: state.snake[0].x + d.x, y: state.snake[0].y + d.y }

    // The edge of the field.
    if (head.x < 0 || head.y < 0 || head.x >= COLS || head.y >= ROWS) {
        loseLife(state, state.snake[0], "crash")
        return
    }

    // Your own tail. The very last segment is about to move out of the way
    // unless the snake is growing this tick, so it does not count.
    const growing = state.pendingGrow > 0
    const body = growing ? state.snake : state.snake.slice(0, -1)
    if (body.some((s) => same(s, head))) {
        loseLife(state, state.snake[0], "crash")
        return
    }

    state.snake.unshift(head)
    if (state.pendingGrow > 0) state.pendingGrow--
    else state.snake.pop()

    const eaten = state.tokens.find((t) => same(t, head))
    if (eaten) {
        state.tokens = state.tokens.filter((t) => t !== eaten)
        const { role } = eaten.character
        const rule = ROLE_RULES[role]

        if (role === "kane") {
            loseLife(state, head, "kane")
            return
        }

        if (role === "shrink") {
            state.events.push("shrink")
            // Shrink now rather than over the next few ticks, so it reads as a hit.
            const remove = Math.min(-rule.grow, state.snake.length - MIN_LENGTH)
            if (remove > 0) state.snake.splice(state.snake.length - remove, remove)
            popup(state, head, `${rule.grow} LENGTH`, rule.glow)
        } else {
            state.events.push(role === "grow" ? "grow" : "eat")
            state.pendingGrow += rule.grow
            addScore(state, rule.points)
            popup(state, head, `+${rule.points}`, rule.glow)

            state.eatenThisLevel++
            if (state.eatenThisLevel >= EATS_PER_LEVEL) {
                state.level++
                state.eatenThisLevel = 0
                state.events.push("levelup")
                addScore(state, 1000)
                popup(state, head, `LEVEL ${state.level}!`, "#ffd400")
            }
        }
    }

    fillField(state)
}
