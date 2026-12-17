/**
 * Builds the web art for Kane's Solitaire and Keys to Bricks from KD's
 * originals in design/games/. Re-run after replacing an original:
 *
 *   node scripts/build-game-art.mjs
 */
import { mkdirSync } from "node:fs"
import sharp from "sharp"

const SOL = "design/games/solitaire/IMG_"
const BRK = "design/games/block-puzzle/IMG_"
const OUT_SOL = "public/games/solitaire"
const OUT_BRK = "public/games/keys-to-bricks"
mkdirSync(`${OUT_SOL}/deck`, { recursive: true })

// ------------------------------------------------------------ raw helpers

const load = async (src) => {
    const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    return { d: data, w: info.width, h: info.height }
}
const blank = (w, h) => ({ d: Buffer.alloc(w * h * 4), w, h })
const toSharp = ({ d, w, h }) => sharp(d, { raw: { width: w, height: h, channels: 4 } })
const png = (img) => toSharp(img).png().toBuffer()
const svg = (w, h, body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`)

/** Bilinear sample of one channel. */
function sample(img, x, y, c) {
    const x0 = Math.max(0, Math.min(img.w - 2, Math.floor(x)))
    const y0 = Math.max(0, Math.min(img.h - 2, Math.floor(y)))
    const fx = Math.max(0, Math.min(1, x - x0))
    const fy = Math.max(0, Math.min(1, y - y0))
    const at = (i, j) => img.d[(j * img.w + i) * 4 + c]
    return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy
}

// -------------------------------------------------------------- solitaire

/** Which original is which card, Ace to King. */
const DECK = {
    H: ["0834", "0868", "0866", "0869", "0867", "0870", "0872", "0874", "0871", "0875", "0818", "0819", "0820"],
    D: ["0835", "0879", "0880", "0878", "0877", "0876", "0881", "0882", "0883", "0885", "0823", "0822", "0821"],
    C: ["0836", "0855", "0856", "0858", "0857", "0859", "0889", "0862", "0888", "0891", "0840", "0838", "0837"],
    S: ["0842", "0850", "0849", "0847", "0845", "0851", "0848", "0853", "0852", "0886", "0844", "0843", "0841"],
}
const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"]
const CARD = { width: 264, height: 396 }

async function cards() {
    for (const [suit, files] of Object.entries(DECK)) {
        for (const [i, file] of files.entries()) {
            let src = `${SOL}${file}.PNG`
            if (file === "0821") {
                // The King of Diamonds was exported without the gold rim the other
                // cards have. Set it inside the rim of the Queen of Diamonds.
                const inner = await sharp(src).resize(964, 1476, { fit: "fill" }).toBuffer()
                const rim = await sharp(`${SOL}0822.PNG`)
                    .ensureAlpha()
                    .composite([{ input: svg(1024, 1536, `<rect x="36" y="36" width="952" height="1464" rx="52"/>`), blend: "dest-out" }])
                    .png()
                    .toBuffer()
                src = await sharp({ create: { width: 1024, height: 1536, channels: 3, background: "#f3e2bd" } })
                    .composite([{ input: inner, left: 30, top: 30 }, { input: rim }])
                    .png()
                    .toBuffer()
            }
            // Trim the sliver of backdrop outside the rim.
            await sharp(src)
                .extract({ left: 8, top: 10, width: 1008, height: 1514 })
                .resize({ ...CARD, fit: "fill" })
                .sharpen({ sigma: 0.6 })
                .webp({ quality: 82 })
                .toFile(`${OUT_SOL}/deck/${RANKS[i]}${suit}.webp`)
        }
    }
    // The back is the right-hand card of IMG_0814, on a near-white checkerboard.
    const sheet = await load(`${SOL}0814.PNG`)
    const isCard = (x, y) => {
        const p = (y * sheet.w + x) * 4
        const [r, g, b] = [sheet.d[p], sheet.d[p + 1], sheet.d[p + 2]]
        return Math.max(r, g, b) - Math.min(r, g, b) > 60 || Math.max(r, g, b) < 110
    }
    let [l, t, r, b] = [sheet.w, sheet.h, 0, 0]
    for (let x = 770; x < sheet.w; x++) if (isCard(x, 512)) { l = Math.min(l, x); r = Math.max(r, x) }
    const mid = (l + r) >> 1
    for (let y = 0; y < sheet.h; y++) if (isCard(mid, y)) { t = Math.min(t, y); b = Math.max(b, y) }
    console.log("card back at", { l, t, r, b })
    await sharp(`${SOL}0814.PNG`)
        .extract({ left: l + 2, top: t + 2, width: r - l - 4, height: b - t - 4 })
        .resize({ ...CARD, fit: "fill" })
        .webp({ quality: 84 })
        .toFile(`${OUT_SOL}/deck/back.webp`)
}

async function solitaireRest() {
    await sharp(`${SOL}0812.PNG`).resize(1400).webp({ quality: 78 }).toFile(`${OUT_SOL}/table.webp`)
    const logo = await sharp(`${SOL}0813.PNG`).trim({ threshold: 1 }).png().toBuffer()
    console.log("solitaire logo", await sharp(logo).resize(900).webp({ quality: 86 }).toFile(`${OUT_SOL}/title.webp`).then((i) => [i.width, i.height]))

    // Cover for the arcade page: the logo over a fan of court cards on the crate.
    const W = 960, H = 540
    const fan = []
    const hand = [["AS", -24, 60, 215], ["QC", -12, 215, 165], ["KH", 0, 375, 150], ["QH", 12, 530, 165], ["JS", 24, 680, 215]]
    for (const [name, deg, left, top] of hand) {
        const card = await sharp(`${OUT_SOL}/deck/${name}.webp`)
            .resize(210, 315)
            .ensureAlpha()
            .composite([{ input: svg(210, 315, `<rect width="210" height="315" rx="16"/>`), blend: "dest-in" }])
            .png()
            .toBuffer()
        fan.push({ input: await sharp(card).rotate(deg, { background: "#0000" }).png().toBuffer(), left, top: top - 130 })
    }
    await sharp(`${SOL}0812.PNG`)
        .resize(W, H, { fit: "cover" })
        .composite([
            { input: svg(W, H, `<rect width="${W}" height="${H}" fill="#000" opacity=".45"/>`) },
            ...fan,
            { input: svg(W, H, `<defs><linearGradient id="g" x2="0" y2="1"><stop offset=".35" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".85"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#g)"/>`) },
            { input: await sharp(logo).resize(560).toBuffer(), left: 200, top: 205 },
        ])
        .webp({ quality: 82 })
        .toFile(`${OUT_SOL}/cover-2.webp`)
}

// --------------------------------------------------------- keys to bricks

/**
 * The brick, seen straight on: the front face of KD's 3D cube with the
 * perspective taken out, so bricks tile edge to edge.
 */
async function brick() {
    const src = await load(`${BRK}0807.PNG`)
    const N = 384
    // Corners of the front face in IMG_0807: top-left, top-right, bottom-right, bottom-left.
    const [p0, p1, p2, p3] = [[493, 218], [1254, 119], [1254, 881], [493, 984]]
    const [dx1, dx2, sx] = [p1[0] - p2[0], p3[0] - p2[0], p0[0] - p1[0] + p2[0] - p3[0]]
    const [dy1, dy2, sy] = [p1[1] - p2[1], p3[1] - p2[1], p0[1] - p1[1] + p2[1] - p3[1]]
    const den = dx1 * dy2 - dx2 * dy1
    const g = (sx * dy2 - dx2 * sy) / den
    const h = (dx1 * sy - sx * dy1) / den
    const out = blank(N, N)
    for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
            const [u, v] = [(x + 0.5) / N, (y + 0.5) / N]
            const k = g * u + h * v + 1
            const X = ((p1[0] - p0[0] + g * p1[0]) * u + (p3[0] - p0[0] + h * p3[0]) * v + p0[0]) / k
            const Y = ((p1[1] - p0[1] + g * p1[1]) * u + (p3[1] - p0[1] + h * p3[1]) * v + p0[1]) / k
            for (let c = 0; c < 4; c++) out.d[(y * N + x) * 4 + c] = sample(src, X, Y, c)
        }
    }
    const c = 34 // the chamfer on the cube's corners
    const mask = svg(N, N, `<path d="M${c} 2H${N - c}L${N - 2} ${c}V${N - c}L${N - c} ${N - 2}H${c}L2 ${N - c}V${c}Z"/>`)
    await toSharp(out)
        .composite([{ input: mask, blend: "dest-in" }])
        .png()
        .toBuffer()
        .then((b) => sharp(b).resize(128, 128).sharpen({ sigma: 0.7 }).webp({ quality: 90 }).toFile(`${OUT_BRK}/brick.webp`))
}

/**
 * The diamond frame (IMG_0809) is landscape and the field is 10 x 20 cells, so
 * re-lay the same diamonds around a portrait field. The rail is half a cell
 * thick; keys-to-bricks-game.tsx relies on that (FRAME).
 */
async function frame() {
    const src = await load(`${BRK}0809.PNG`)
    const RAIL = 58
    const W = RAIL * 22, H = RAIL * 42
    const out = blank(W, H)
    const lum = (x, y) => src.d[(y * src.w + x) * 4] + src.d[(y * src.w + x) * 4 + 1] + src.d[(y * src.w + x) * 4 + 2]

    /** The spacing of the stones along a clean stretch, by self-similarity. */
    const period = (at, from, span) => {
        let best = [Infinity, 0]
        for (let p = 38; p <= 54; p++) {
            let e = 0
            for (let i = 0; i < span - p * 2; i++) e += Math.abs(at(from + i) - at(from + i + p)) + Math.abs(at(from + i) - at(from + i + p * 2))
            e /= span - p * 2
            if (e < best[0]) best = [e, p]
        }
        return best[1]
    }
    const px = period((i) => lum(i, 22), 235, 420)
    const py = period((i) => lum(32, i), 140, 250)
    console.log("stone spacing", px, py)

    const put = (x, y, X, Y) => {
        if (x < 0 || y < 0 || x >= W || y >= H) return
        for (let c = 0; c < 3; c++) out.d[(y * W + x) * 4 + c] = sample(src, X, Y, c)
        out.d[(y * W + x) * 4 + 3] = 255
    }
    // Rails: a clean run of stones, starting on the middle of one, laid forwards
    // and then backwards so the gold never jumps at a join.
    const rail = (length, from, p, runs, draw) => {
        const inner = length - 2 * 97
        const n = Math.round(inner / p)
        const step = inner / n
        for (let i = 0; i < length; i++) {
            const t = (((i - 97) / step) % (runs * 2) + runs * 2) % (runs * 2)
            const stones = t > runs ? runs * 2 - t : t
            for (let j = 0; j < RAIL; j++) draw(i, j, from + stones * p)
        }
    }
    const [sw, sh] = [src.w - 1, src.h - 1]
    rail(H, 157, py, 5, (i, j, s) => { put(j, i, j + 8, s); put(W - 1 - j, i, sw - j - 8, s) })
    rail(W, 232, px, 8, (i, j, s) => { put(i, j, s, j); put(i, H - 1 - j, s, sh - j) })
    // Corners: the big stone and the rounded outside edge. The bracket behind it
    // is left out, because it would cover the corner bricks.
    for (let y = 0; y < 98; y++) {
        for (let x = 0; x < 98; x++) {
            if (Math.hypot(x + 8 - 54, y - 48) > 45 && !(x < 46 && y < 48)) continue
            put(x, y, x + 8, y)
            put(W - 1 - x, y, sw - x - 8, y)
            put(x, H - 1 - y, x + 8, sh - y)
            put(W - 1 - x, H - 1 - y, sw - x - 8, sh - y)
        }
    }
    const mask = svg(W, H, `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="44"/>`)
    const base = await sharp(await png(out)).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer()

    // The gold glints halfway along each side, as light rather than as paint.
    const glint = async (cx, cy) => {
        const R = 84
        const g = blank(R * 2, R * 2)
        for (let y = 0; y < R * 2; y++) {
            for (let x = 0; x < R * 2; x++) {
                const fade = Math.max(0, 1 - Math.hypot(x - R, y - R) / R)
                const c = [0, 1, 2].map((k) => sample(src, cx - R + x, cy - R + y, k))
                const a = Math.max(...c) * fade
                const p = (y * R * 2 + x) * 4
                const m = Math.max(...c, 1)
                c.forEach((v, k) => (g.d[p + k] = (v / m) * 255))
                g.d[p + 3] = a
            }
        }
        return { input: await png(g), R }
    }
    const top = await glint(836, 44)
    const left = await glint(58, 457)
    const bottom = await glint(836, sh - 44)
    const right = await glint(sw - 58, 457)
    const at = (g, x, y) => ({ input: g.input, left: Math.round(x - g.R), top: Math.round(y - g.R) })
    const PAD = 100
    const framed = await sharp({ create: { width: W + PAD * 2, height: H + PAD * 2, channels: 4, background: "#0000" } })
        .composite([
            { input: base, left: PAD, top: PAD },
            at(top, PAD + W / 2, PAD + 44),
            at(bottom, PAD + W / 2, PAD + H - 44),
            at(left, PAD + 50, PAD + H / 2),
            at(right, PAD + W - 50, PAD + H / 2),
        ])
        .png()
        .toBuffer()
    await sharp(framed).extract({ left: PAD, top: PAD, width: W, height: H }).resize(880, 1680).webp({ quality: 84 }).toFile(`${OUT_BRK}/frame.webp`)
}

async function bricksRest() {
    const logo = await sharp(`${BRK}0810.PNG`).trim({ threshold: 1 }).png().toBuffer()
    console.log("bricks logo", await sharp(logo).resize(900).webp({ quality: 86 }).toFile(`${OUT_BRK}/title.webp`).then((i) => [i.width, i.height]))

    const W = 960, H = 540, S = 60
    const tile = await sharp(`${OUT_BRK}/brick.webp`).resize(S, S).png().toBuffer()
    // Bricks stacked up the sides and along the floor, the logo in the middle.
    const heights = [6, 5, 5, 3, 2, 1, 1, 1, 1, 1, 2, 3, 4, 5, 6, 5]
    const wall = heights.flatMap((n, x) => Array.from({ length: n }, (_, i) => ({ input: tile, left: x * S, top: H - (i + 1) * S })))
    await sharp({ create: { width: W, height: H, channels: 3, background: "#0a0a0b" } })
        .composite([
            ...wall,
            { input: svg(W, H, `<defs><radialGradient id="g"><stop offset=".3" stop-color="#000" stop-opacity=".8"/><stop offset="1" stop-color="#000" stop-opacity=".15"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#g)"/>`) },
            { input: await sharp(logo).resize({ height: 440 }).toBuffer(), gravity: "centre" },
        ])
        .webp({ quality: 82 })
        .toFile(`${OUT_BRK}/cover-2.webp`)
}

await cards()
await solitaireRest()
await brick()
await frame()
await bricksRest()
