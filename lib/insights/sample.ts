/**
 * Sample Insights data, generated rather than tracked.
 *
 * This lets the whole Insights section be built, reviewed and shown to KD
 * before any analytics tables exist. It is deterministic (seeded per period), so
 * the numbers hold still between reloads, and internally consistent: orders
 * come from sessions, revenue from orders, funnels only ever narrow, and the
 * previous period is generated the same way as the current one.
 *
 * Names are deliberately generic ("Sample book …", "Customer #…"): these
 * numbers must never be mistaken for the real performance of a real title or
 * a real person. Every page also shows a "Sample data" banner while
 * Insights.isSample is true.
 */

import type {
    BookClubReport,
    Bucket,
    CustomersReport,
    DailyPoint,
    DealersReport,
    EmailReport,
    GamesReport,
    Insights,
    InventoryReport,
    Kpi,
    OverviewReport,
    Period,
    ProductsReport,
    ProfitReport,
    ReadingReport,
    Row,
    SalesReport,
    TrafficReport,
} from "./types"
import { STORE_TIME_ZONE, addDays, daysBetween, todayInStore } from "./types"

// ------------------------------------------------------------------ helpers

function rng(seed: number) {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6d2b79f5) >>> 0
        let t = a
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

function hash(text: string): number {
    let h = 2166136261
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
    return h >>> 0
}

const round = (n: number, dp = 0) => Math.round(n * 10 ** dp) / 10 ** dp
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

function kpi(current: number[], previous: number[], mode: "sum" | "mean" = "sum"): Kpi {
    const agg = (xs: number[]) => (mode === "sum" ? sum(xs) : sum(xs) / Math.max(1, xs.length))
    return { value: round(agg(current), 2), previous: round(agg(previous), 2), trend: current.map((v) => round(v, 2)) }
}

/** Split a whole into parts by weight, as integers that add back up to the whole. */
function split(total: number, weights: number[]): number[] {
    const w = sum(weights) || 1
    const parts = weights.map((x) => Math.floor((total * x) / w))
    if (parts.length) parts[0] += total - sum(parts)
    return parts
}

// -------------------------------------------------------------- the traffic

/** Daily traffic for `days` days starting on `from`. */
function dailySeries(from: string, days: number, today: string, rand: () => number): DailyPoint[] {
    const out: DailyPoint[] = []
    for (let i = 0; i < days; i++) {
        const date = addDays(from, i)
        const daysAgo = daysBetween(date, today)
        const weekday = new Date(`${date}T12:00:00Z`).getUTCDay()
        // Weekends busier, a gentle upward trend (floored, for long custom ranges), and noise.
        const weekend = weekday === 0 || weekday === 6 ? 1.22 : weekday === 5 ? 1.1 : 1
        const growth = Math.max(0.55, 1 + (120 - daysAgo) * 0.0012)
        const visitors = Math.round(300 * weekend * growth * (0.85 + rand() * 0.3))
        const sessions = Math.round(visitors * (1.18 + rand() * 0.12))
        const orders = Math.max(0, Math.round(sessions * (0.017 + rand() * 0.01)))
        const revenue = round(orders * (21 + rand() * 9), 2)
        out.push({ date, visitors, sessions, orders, revenue })
    }
    return out
}

/** Share of a day's traffic in each hour: quiet overnight, busiest in the evening. */
const HOUR_WEIGHTS = [2, 1.2, 0.8, 0.6, 0.6, 0.9, 1.8, 3, 4, 4.6, 5, 5.4, 5.8, 5.6, 5.2, 5.2, 5.6, 6.2, 7, 7.6, 7.8, 7, 5.4, 3.6]

/**
 * Regroup a daily series into the period's bucket. One day becomes `hours`
 * hourly points (the hours elapsed so far, for today); long periods become
 * weeks, counted back from the last day so the newest week is whole, with any
 * odd days folded into the first week.
 */
export function toBuckets(daily: DailyPoint[], bucket: Bucket, hours = 24): DailyPoint[] {
    if (bucket === "day") return daily
    if (bucket === "hour") {
        const d = daily[0]
        const w = HOUR_WEIGHTS.slice(0, hours)
        const share = sum(w) / sum(HOUR_WEIGHTS)
        const visitors = split(Math.round(d.visitors * share), w)
        const sessions = split(Math.round(d.sessions * share), w)
        const orders = split(Math.round(d.orders * share), w)
        const perOrder = d.orders ? d.revenue / d.orders : 0
        return w.map((_, h) => ({
            date: `${d.date}T${String(h).padStart(2, "0")}`,
            visitors: visitors[h],
            sessions: sessions[h],
            orders: orders[h],
            revenue: round(orders[h] * perOrder, 2),
        }))
    }
    const groups: DailyPoint[][] = []
    for (let end = daily.length; end > 0; end -= 7) groups.unshift(daily.slice(Math.max(0, end - 7), end))
    if (groups.length > 1 && groups[0].length < 7) groups[1] = [...groups.shift()!, ...groups[0]]
    return groups.map((g) => ({
        date: g[0].date,
        visitors: sum(g.map((p) => p.visitors)),
        sessions: sum(g.map((p) => p.sessions)),
        orders: sum(g.map((p) => p.orders)),
        revenue: round(sum(g.map((p) => p.revenue)), 2),
    }))
}

// ---------------------------------------------------------------- reports

function overview(cur: DailyPoint[], prev: DailyPoint[], rand: () => number): OverviewReport {
    const pick = (xs: DailyPoint[], k: keyof Omit<DailyPoint, "date">) => xs.map((d) => d[k] as number)
    const conv = (xs: DailyPoint[]) => xs.map((d) => (d.sessions ? (d.orders / d.sessions) * 100 : 0))
    const aov = (xs: DailyPoint[]) => {
        const o = sum(pick(xs, "orders"))
        return o ? sum(pick(xs, "revenue")) / o : 0
    }
    const visitors = sum(pick(cur, "visitors"))
    const sessions = sum(pick(cur, "sessions"))
    const [mobile, desktop, tablet] = split(sessions, [68, 27, 5])
    const returning = Math.round(visitors * 0.31)

    const pages: [string, string, number, number][] = [
        ["/", "Home", 0.31, 48],
        ["/browse", "Books", 0.19, 95],
        ["/book-club", "Book Club", 0.11, 72],
        ["/morefunk", "More Funk", 0.09, 64],
        ["/games", "Games", 0.07, 31],
        ["/games/snaked-out", "Kane's Snaked Out", 0.05, 344],
        ["/characters", "Characters", 0.04, 58],
        ["/cart", "Cart", 0.03, 41],
    ]
    const pageViews = Math.round(sessions * 3.4)

    const cities: [string, string, number][] = [
        ["Atlanta", "GA", 0.22],
        ["Houston", "TX", 0.07],
        ["Chicago", "IL", 0.06],
        ["Charlotte", "NC", 0.05],
        ["New York", "NY", 0.05],
        ["Dallas", "TX", 0.04],
        ["Los Angeles", "CA", 0.04],
        ["Detroit", "MI", 0.03],
    ]
    const orders = sum(pick(cur, "orders"))

    return {
        kpis: {
            visitors: kpi(pick(cur, "visitors"), pick(prev, "visitors")),
            sessions: kpi(pick(cur, "sessions"), pick(prev, "sessions")),
            orders: kpi(pick(cur, "orders"), pick(prev, "orders")),
            revenue: kpi(pick(cur, "revenue"), pick(prev, "revenue")),
            conversionRate: {
                ...kpi(conv(cur), conv(prev), "mean"),
                value: round((orders / sessions) * 100, 2),
                previous: round((sum(pick(prev, "orders")) / sum(pick(prev, "sessions"))) * 100, 2),
            },
            averageOrderValue: { value: round(aov(cur), 2), previous: round(aov(prev), 2), trend: cur.map((d) => (d.orders ? round(d.revenue / d.orders, 2) : 0)) },
        },
        daily: cur,
        newVsReturning: { newVisitors: visitors - returning, returning },
        devices: [
            { label: "Phone", value: mobile },
            { label: "Desktop", value: desktop },
            { label: "Tablet", value: tablet },
        ],
        topPages: pages.map(([path, label, share, secs]) => ({
            page: label,
            path,
            views: Math.round(pageViews * share * (0.9 + rand() * 0.2)),
            avgTime: round(secs / 60, 1),
        })),
        topCities: cities.map(([city, region, share]) => ({
            city: `${city}, ${region}`,
            sessions: Math.round(sessions * share),
            orders: Math.round(orders * share * (0.8 + rand() * 0.5)),
        })),
    }
}

function traffic(cur: DailyPoint[], rand: () => number): TrafficReport {
    const sessions = sum(cur.map((d) => d.sessions))
    const orders = sum(cur.map((d) => d.orders))
    const revenue = sum(cur.map((d) => d.revenue))
    // [source, medium, share of sessions, relative conversion]
    const defs: [string, string, number, number][] = [
        ["Instagram", "social", 34, 0.8],
        ["Direct (typed or bookmarked)", "none", 21, 1.4],
        ["GoHighLevel email", "email", 14, 2.3],
        ["Google search", "organic", 12, 1.1],
        ["Facebook", "social", 9, 0.7],
        ["TikTok", "social", 6, 0.5],
        ["Other sites", "referral", 4, 0.9],
    ]
    const sessionParts = split(sessions, defs.map((d) => d[2]))
    const orderParts = split(orders, defs.map((d, i) => sessionParts[i] * d[3]))
    const revenueParts = orderParts.map((o) => o * (revenue / Math.max(1, orders)) * (0.9 + rand() * 0.2))

    const campaigns: [string, string, number][] = [
        ["Holiday gift guide", "GoHighLevel email", 0.06],
        ["Snaked Out launch", "Instagram", 0.05],
        ["Book Club December pick", "GoHighLevel email", 0.04],
        ["More Funk candles drop", "Instagram", 0.03],
        ["Dealer code push", "Facebook", 0.02],
    ]

    // [term, share of visits that searched it, results found]. Zero results
    // is demand the store doesn't meet: books or products it doesn't carry.
    const searchDefs: [string, number, number][] = [
        ["kane", 0.031, 6],
        ["book club", 0.018, 2],
        ["sci fi", 0.014, 9],
        ["t shirt", 0.011, 3],
        ["candle", 0.009, 2],
        ["somes", 0.007, 3],
        ["hoodie", 0.006, 0],
        ["audiobook", 0.004, 0],
        ["hardcover", 0.003, 0],
        ["kane action figure", 0.002, 0],
        ["poster", 0.002, 0],
    ]
    const searchRows: Row[] = searchDefs.map(([term, share, results]) => {
        const searches = Math.round(sessions * share * (0.85 + rand() * 0.3))
        return {
            term,
            searches,
            results,
            clicked: results ? round(40 + rand() * 35, 0) : 0,
            status: results ? "Found" : "Not carried",
        }
    })

    const landing: [string, number, number, number][] = [
        ["Home", 0.42, 38, 2.4],
        ["A book page", 0.17, 44, 3.1],
        ["Book Club", 0.12, 41, 2.6],
        ["Games", 0.1, 29, 0.9],
        ["More Funk", 0.09, 47, 1.8],
        ["Characters", 0.05, 52, 0.7],
    ]

    return {
        sources: defs.map(([source, medium], i) => ({
            source,
            medium,
            sessions: sessionParts[i],
            orders: orderParts[i],
            revenue: round(revenueParts[i], 2),
            conversion: round((orderParts[i] / Math.max(1, sessionParts[i])) * 100, 2),
        })),
        campaigns: campaigns.map(([campaign, source, share]) => {
            const s = Math.round(sessions * share)
            const o = Math.round(s * (0.02 + rand() * 0.03))
            return { campaign, source, sessions: s, orders: o, revenue: round(o * 26 * (0.9 + rand() * 0.2), 2) }
        }),
        landingPages: landing.map(([page, share, bounce, conv]) => ({
            page,
            sessions: Math.round(sessions * share),
            bounceRate: bounce,
            conversion: conv,
        })),
        searches: searchRows,
        totalSearches: sum(searchRows.map((r) => r.searches as number)),
    }
}

function sales(cur: DailyPoint[], prev: DailyPoint[], rand: () => number): SalesReport {
    const sessions = sum(cur.map((d) => d.sessions))
    const orders = sum(cur.map((d) => d.orders))
    const viewed = Math.round(sessions * 0.46)
    const added = Math.round(viewed * 0.14)
    const checkout = Math.round(added * 0.58)
    const submitted = Math.max(orders, Math.round(checkout * 0.74))
    const revenue = sum(cur.map((d) => d.revenue))
    const aov = revenue / Math.max(1, orders)
    const dealerOrders = Math.round(orders * 0.18)
    return {
        revenue: kpi(cur.map((d) => d.revenue), prev.map((d) => d.revenue)),
        orders: kpi(cur.map((d) => d.orders), prev.map((d) => d.orders)),
        abandonedCarts: { count: added - orders, value: round((added - orders) * aov * 0.9, 2) },
        funnel: [
            { step: "Viewed a product", count: viewed },
            { step: "Added to cart", count: added },
            { step: "Started checkout", count: checkout },
            { step: "Submitted payment", count: submitted },
            { step: "Paid", count: orders },
        ],
        dealerCodes: {
            orders: dealerOrders,
            revenue: round(dealerOrders * aov * 0.65, 2),
            discount: round(dealerOrders * aov * 0.35, 2),
            newCustomers: Math.round(dealerOrders * (0.4 + rand() * 0.2)),
        },
        paymentErrors: [
            { error: "Card declined", count: Math.round((submitted - orders) * 0.55) },
            { error: "Incorrect card details", count: Math.round((submitted - orders) * 0.25) },
            { error: "Bank authentication not completed", count: Math.round((submitted - orders) * 0.15) },
            { error: "Other", count: Math.round((submitted - orders) * 0.05) },
        ],
        daily: cur,
        revenueByLine: split(Math.round(revenue * 100), [38, 22, 24, 16]).map((cents, i) => ({
            line: ["Physical books", "E-books", "More Funk merchandise", "Book Club memberships"][i],
            revenue: cents / 100,
            orders: split(orders, [34, 28, 22, 16])[i],
            share: round((cents / Math.max(1, revenue * 100)) * 100, 1),
        })),
        customerMix: (() => {
            const firstOrders = Math.round(orders * 0.58)
            const firstAov = aov * 0.92
            const firstRevenue = round(firstOrders * firstAov, 2)
            const repeatOrders = orders - firstOrders
            const repeatRevenue = round(Math.max(0, revenue - firstRevenue), 2)
            const repeatCustomers = Math.max(repeatOrders ? 1 : 0, Math.round(repeatOrders / 1.4))
            return [
                { group: "First-time customers", customers: firstOrders, orders: firstOrders, revenue: firstRevenue, averageOrder: round(firstRevenue / Math.max(1, firstOrders), 2) },
                { group: "Returning customers", customers: repeatCustomers, orders: repeatOrders, revenue: repeatRevenue, averageOrder: round(repeatRevenue / Math.max(1, repeatOrders), 2) },
            ]
        })(),
    }
}

function products(cur: DailyPoint[], rand: () => number): ProductsReport {
    const sessions = sum(cur.map((d) => d.sessions))
    const defs: [string, "Book" | "More Funk", string, number, number, number][] = [
        // title, type, category, view weight, add rate, price
        ["Sample book A", "Book", "Sci-Fi", 18, 0.16, 14.99],
        ["Sample book B", "Book", "Fantasy", 14, 0.12, 12.99],
        ["Sample book C", "Book", "Mystery", 12, 0.09, 12.99],
        ["Sample book D", "Book", "Thriller", 11, 0.05, 14.99],
        ["Sample book E", "Book", "Biography", 8, 0.14, 16.99],
        ["Sample book F", "Book", "Romance", 7, 0.11, 11.99],
        ["Sample book G", "Book", "Sci-Fi", 6, 0.03, 9.99],
        ["Sample T-shirt", "More Funk", "T-Shirts & Apparel", 9, 0.1, 29.99],
        ["Sample candle", "More Funk", "Candles", 6, 0.13, 22.0],
        ["Sample foaming soap", "More Funk", "Foaming Soaps", 4, 0.12, 12.0],
        ["Sample trading cards", "More Funk", "Trading Cards", 5, 0.04, 9.99],
    ]
    const totalViews = Math.round(sessions * 0.62)
    const views = split(totalViews, defs.map((d) => d[3]))
    return {
        products: defs.map(([title, type, category, , addRate, price], i) => {
            const v = views[i]
            const adds = Math.round(v * addRate * (0.85 + rand() * 0.3))
            const purchases = Math.round(adds * (0.45 + rand() * 0.25))
            return {
                product: title,
                type,
                category,
                views: v,
                addToCart: adds,
                purchases,
                conversion: round((purchases / Math.max(1, v)) * 100, 1),
                revenue: round(purchases * price, 2),
            }
        }),
    }
}

/** The Book Club's monthly fee, after the $49.99 joining payment. */
const MONTHLY_FEE = 3.99

function bookClub(period: Period, cur: DailyPoint[], rand: () => number): BookClubReport {
    const sessions = sum(cur.map((d) => d.sessions))
    const viewed = Math.round(sessions * 0.13)
    const opened = Math.round(viewed * 0.08)
    const picked = Math.round(opened * 0.72)
    const details = Math.round(picked * 0.81)
    const paid = Math.round(details * 0.64)
    // Members on the last day; the line before it is rebuilt from the day's
    // joins, cancellations and returns, so the three tiles add up to the change.
    const endMembers = 214
    const joins = paid
    const reactivations = Math.max(1, Math.round(period.days * 0.05))
    // Over long periods joins pile up; cap the club's net growth at ~45% of
    // today's size so the line never starts below zero.
    const maxNet = Math.round(endMembers * 0.45)
    const cancels = Math.max(Math.round(joins * 0.6), joins + reactivations - maxNet)
    const trendOf = (total: number) => split(total, cur.map(() => 0.5 + rand()))
    const joinsByDay = trendOf(joins)
    const cancelsByDay = trendOf(cancels)
    const backByDay = trendOf(reactivations)
    const net = joinsByDay.map((j, i) => j - cancelsByDay[i] + backByDay[i])
    let m = endMembers - sum(net)
    const startMembers = m
    const membersDaily = net.map((n, i) => {
        m += n
        return { date: cur[i].date, members: m }
    })
    return {
        members: { value: endMembers, previous: startMembers, trend: membersDaily.map((d) => d.members) },
        joins: { value: joins, previous: Math.round(joins * 0.86), trend: joinsByDay },
        cancellations: { value: cancels, previous: Math.round(cancels * 1.15), trend: cancelsByDay },
        reactivations: { value: reactivations, previous: Math.max(1, reactivations - 1), trend: backByDay },
        failedPayments: Math.round(period.days * 0.09),
        funnel: [
            { step: "Viewed Book Club page", count: viewed },
            { step: "Opened join form", count: opened },
            { step: "Picked free books", count: picked },
            { step: "Entered size & address", count: details },
            { step: "Paid $49.99", count: paid },
        ],
        membersDaily,
        mrr: { value: round(endMembers * MONTHLY_FEE, 2), previous: round(startMembers * MONTHLY_FEE, 2), trend: membersDaily.map((d) => round(d.members * MONTHLY_FEE, 2)) },
        mrrDaily: membersDaily.map((d) => ({ date: d.date, mrr: round(d.members * MONTHLY_FEE, 2) })),
        monthlyFee: MONTHLY_FEE,
        cancelReasons: [
            { reason: "Missed monthly payment", members: Math.round(cancels * 0.55) },
            { reason: "Cancelled from dashboard", members: Math.round(cancels * 0.35) },
            { reason: "Card expired", members: Math.round(cancels * 0.1) },
        ],
    }
}

function reading(period: Period, buckets: number, rand: () => number): ReadingReport {
    const books: [string, number, number, number][] = [
        ["Sample book A", 64, 71, 22],
        ["Sample book B", 51, 58, 18],
        ["Sample book E", 38, 82, 26],
        ["Sample book C", 33, 44, 15],
        ["Sample book F", 21, 63, 19],
        ["Sample book G", 12, 27, 9],
    ]
    const scale = period.days / 30
    const rows = books.map(([title, readers, furthest, minutes]) => {
        const r = Math.max(1, Math.round(readers * scale * (0.9 + rand() * 0.2)))
        return {
            book: title,
            readers: r,
            opens: Math.round(r * (2.4 + rand())),
            furthest: furthest,
            finishRate: round(furthest * 0.55, 0),
            minutesPerReader: minutes,
        }
    })
    const readers = sum(rows.map((r) => r.readers as number))
    const minutes = sum(rows.map((r) => (r.readers as number) * (r.minutesPerReader as number)))
    const trend = split(minutes, Array.from({ length: buckets }, () => 0.6 + rand()))
    return {
        readers: { value: readers, previous: Math.round(readers * 0.91), trend: split(readers, trend.map((t) => t + 1)) },
        minutesRead: { value: minutes, previous: Math.round(minutes * 0.88), trend },
        books: rows,
    }
}

function games(cur: DailyPoint[], rand: () => number): GamesReport {
    const names = ["Kane's Snaked Out", "Kane's Solitaire", "Kane's Keys to Bricks"]
    const weights = [0.5, 0.3, 0.2]
    const daily = cur.map((d) => {
        const total = Math.round(d.visitors * 0.09 * (0.8 + rand() * 0.4))
        const [a, b, c] = split(total, weights.map((w) => w * (0.85 + rand() * 0.3)))
        return { date: d.date, [names[0]]: a, [names[1]]: b, [names[2]]: c }
    })
    const playsBy = names.map((n) => sum(daily.map((d) => d[n] as number)))
    const plays = sum(playsBy)
    const prevPlays = Math.round(plays * 0.8)
    const playsTrend = daily.map((d) => sum(names.map((n) => d[n] as number)))
    const players = Math.round(plays / 2.7)
    const stats: [number, string, number, string][] = [
        [4.2, "Average score 3,850 · reached level 3 in 41% of games", 11, "Level 3"],
        [7.9, "Won 18% of games · draw 1 chosen 84% of the time", 9, "Won"],
        [5.6, "Average 14 lines · best 112", 7, "10+ lines"],
    ]
    return {
        plays: { value: plays, previous: prevPlays, trend: playsTrend },
        players: { value: players, previous: Math.round(players * 0.83), trend: playsTrend.map((p) => Math.round(p / 2.7)) },
        wentOnToShop: 14,
        games: names.map((name, i) => ({
            game: name,
            plays: playsBy[i],
            players: Math.round(playsBy[i] / (2.2 + i * 0.4)),
            avgMinutes: stats[i][0],
            highlights: stats[i][1],
            wentOnToShop: stats[i][2],
        })),
        daily,
        gameNames: names,
    }
}

function customers(today: string, rand: () => number): CustomersReport {
    const segments: [string, string, number][] = [
        ["Sci-Fi & Fantasy readers", "Viewed or bought mostly Sci-Fi or Fantasy", 412],
        ["Mystery & Thriller readers", "Viewed or bought mostly Mystery or Thriller", 268],
        ["More Funk shoppers", "Bought or added merchandise to cart", 197],
        ["Book Club members", "Active paid members", 214],
        ["Gamers", "Played a game 3+ times", 356],
        ["Cart abandoners", "Added to cart in the last 14 days, did not buy", 88],
        ["Lapsed buyers", "Bought before, no visit in 60+ days", 143],
    ]
    const interests = [
        ["Sci-Fi", 31],
        ["Fantasy", 19],
        ["Mystery", 14],
        ["Thriller", 11],
        ["T-Shirts & Apparel", 9],
        ["Biography", 7],
        ["Candles", 5],
        ["Romance", 4],
    ].map(([label, value]) => ({ label: label as string, value: value as number }))

    const interestPool = ["Sci-Fi", "Fantasy", "Mystery", "Thriller", "Apparel", "Candles", "Biography", "Games"]
    const segmentNames = segments.map((s) => s[0])
    const rows: Row[] = Array.from({ length: 14 }, (_, i) => {
        const a = interestPool[Math.floor(rand() * interestPool.length)]
        let b = interestPool[Math.floor(rand() * interestPool.length)]
        if (b === a) b = interestPool[(interestPool.indexOf(a) + 3) % interestPool.length]
        const orders = Math.floor(rand() * 6)
        return {
            customer: `Customer #${1040 + i * 7}`,
            interests: [a, b],
            segment: segmentNames[Math.floor(rand() * segmentNames.length)],
            lastVisit: addDays(today, -Math.floor(rand() * 40)),
            visits: 1 + Math.floor(rand() * 24),
            orders,
            spend: round(orders * (18 + rand() * 20), 2),
        }
    })
    return {
        segments: segments.map(([segment, rule, count]) => ({ segment, rule, customers: count })),
        customers: rows,
        interests,
    }
}

function profit(cur: DailyPoint[], prev: DailyPoint[], sales: SalesReport, products: ProductsReport): ProfitReport {
    // Sample cost as a share of each line's revenue. Real costs need a cost per
    // product, which the catalog doesn't store yet.
    const costShare: Record<string, number> = {
        "Physical books": 0.46,
        "E-books": 0.12,
        "More Funk merchandise": 0.52,
        "Book Club memberships": 0.31,
    }
    const byLine = sales.revenueByLine.map((r) => {
        const revenue = Number(r.revenue)
        const cost = round(revenue * costShare[String(r.line)], 2)
        return { line: r.line, revenue, cost, profit: round(revenue - cost, 2), margin: round(((revenue - cost) / Math.max(1, revenue)) * 100, 1) }
    })
    const blended = sum(byLine.map((r) => r.cost)) / Math.max(1, sum(byLine.map((r) => r.revenue)))
    const rev = cur.map((d) => d.revenue)
    const prevRev = prev.map((d) => d.revenue)
    // Last period's margin a little lower, so the comparison has something to say.
    const prevBlended = blended + 0.02
    const revenue = kpi(rev, prevRev)
    const cost = kpi(rev.map((v) => v * blended), prevRev.map((v) => v * prevBlended))
    const profitKpi = kpi(rev.map((v) => v * (1 - blended)), prevRev.map((v) => v * (1 - prevBlended)))
    const unitCost = (type: string, price: number) => round(price * (type === "Book" ? 0.44 : 0.5), 2)
    const byProduct = products.products.map((p) => {
        const revenueP = Number(p.revenue)
        const sold = Number(p.purchases)
        const price = sold ? revenueP / sold : 0
        const c = round(sold * unitCost(String(p.type), price), 2)
        return {
            product: p.product,
            type: p.type,
            category: p.category,
            sold,
            revenue: revenueP,
            unitCost: unitCost(String(p.type), price),
            cost: c,
            profit: round(revenueP - c, 2),
            margin: revenueP ? round(((revenueP - c) / revenueP) * 100, 1) : 0,
        }
    })
    return {
        revenue,
        cost,
        profit: profitKpi,
        margin: {
            value: round((profitKpi.value / Math.max(1, revenue.value)) * 100, 1),
            previous: round((profitKpi.previous / Math.max(1, revenue.previous)) * 100, 1),
        },
        byLine,
        byProduct,
    }
}

function inventory(period: Period, products: ProductsReport): InventoryReport {
    // Stock levels don't depend on the period, so they get their own fixed seed.
    const stockRand = rng(4242)
    const prices: Record<string, number> = {
        "Sample book A": 14.99, "Sample book B": 12.99, "Sample book C": 12.99, "Sample book D": 14.99,
        "Sample book E": 16.99, "Sample book F": 11.99, "Sample book G": 9.99,
        "Sample T-shirt": 29.99, "Sample candle": 22, "Sample foaming soap": 12, "Sample trading cards": 9.99,
    }
    const tracked = products.products.map((p) => ({
        item: p.type === "Book" ? `${p.product} (paperback)` : String(p.product),
        type: p.type === "Book" ? "Physical book" : "More Funk",
        category: p.category,
        price: prices[String(p.product)] ?? 12,
        // Paper is roughly half of a book's sales; merchandise is all physical.
        sold: p.type === "Book" ? Math.round(Number(p.purchases) * 0.5) : Number(p.purchases),
    }))
    // Two items that barely move, so the slow-moving list has something real-looking in it.
    tracked.push(
        { item: "Sample tote bag", type: "More Funk", category: "Accessories", price: 18, sold: Math.round(period.days / 90) },
        { item: "Sample sticker pack", type: "More Funk", category: "Miscellaneous Items", price: 6, sold: 0 },
    )
    const items: Row[] = tracked.map((t) => {
        const onHand = Math.round(3 + stockRand() * 60)
        const perDay = t.sold / period.days
        const daysOfStock = perDay > 0 ? Math.round(onHand / perDay) : null
        const per30 = perDay * 30
        const status = onHand < 8 ? "Low stock" : per30 < 2 ? "Slow-moving" : "OK"
        return {
            item: t.item,
            type: t.type,
            category: t.category,
            onHand,
            price: t.price,
            value: round(onHand * t.price, 2),
            sold: t.sold,
            daysOfStock,
            status,
        }
    })
    return {
        unitsOnHand: sum(items.map((r) => r.onHand as number)),
        retailValue: round(sum(items.map((r) => r.value as number)), 2),
        lowStock: items.filter((r) => r.status === "Low stock").length,
        slowMoving: items.filter((r) => r.status === "Slow-moving").length,
        items,
    }
}

/** Until KD sets the real dealer commission, reports use this placeholder. */
const PLACEHOLDER_COMMISSION_RATE = 10

function dealers(sales: SalesReport, rand: () => number): DealersReport {
    const { orders, revenue, discount, newCustomers } = sales.dealerCodes
    const names = ["A", "B", "C", "D", "E", "F"]
    const orderParts = split(orders, [30, 22, 17, 13, 10, 8])
    const newParts = split(newCustomers, [30, 22, 17, 13, 10, 8])
    const perOrder = orders ? revenue / orders : 0
    const discountPerOrder = orders ? discount / orders : 0
    const rows: Row[] = names.map((n, i) => {
        const o = orderParts[i]
        const sale = round(o * perOrder, 2)
        const visits = Math.round(o / (0.04 + rand() * 0.05)) || Math.round(5 + rand() * 20)
        return {
            dealer: `Sample dealer ${n}`,
            code: `KANE-SAMPLE${n}-0000`,
            visits,
            orders: o,
            conversion: round((o / Math.max(1, visits)) * 100, 1),
            sales: sale,
            discount: round(o * discountPerOrder, 2),
            newCustomers: newParts[i],
            commission: round((sale * PLACEHOLDER_COMMISSION_RATE) / 100, 2),
        }
    })
    return {
        orders,
        sales: revenue,
        discount,
        commissionRate: PLACEHOLDER_COMMISSION_RATE,
        commission: round(sum(rows.map((r) => r.commission as number)), 2),
        newCustomers,
        dealers: rows,
    }
}

function email(cur: DailyPoint[], traffic: TrafficReport, rand: () => number): EmailReport {
    const src = traffic.sources.find((s) => s.medium === "email")
    const clicks = Math.round(Number(src?.sessions ?? 0) * 0.92)
    const opens = Math.round(clicks / 0.11)
    const sent = Math.round(opens / 0.41)
    const unsubs = Math.max(0, Math.round(sent * 0.0021))
    const weights = cur.map((d) => d.visitors)
    const sentT = split(sent, weights)
    const openT = split(opens, weights)
    const clickT = split(clicks, weights)
    const unsubT = split(unsubs, weights)
    const prev = (xs: number[], f: number) => xs.map((x) => x * f)
    const campaigns: [string, number][] = [
        ["Holiday gift guide", 0.27],
        ["Book Club December pick", 0.22],
        ["Welcome series", 0.18],
        ["Cart reminder", 0.12],
        ["More Funk candles drop", 0.12],
        ["Win-back: lapsed buyers", 0.09],
    ]
    const sentParts = split(sent, campaigns.map((c) => c[1]))
    const revenue = round(Number(src?.revenue ?? 0), 2)
    const orders = Number(src?.orders ?? 0)
    const orderParts = split(orders, campaigns.map((c, i) => c[1] * (i === 3 ? 2.2 : 1)))
    return {
        sent: kpi(sentT, prev(sentT, 0.9)),
        opened: kpi(openT, prev(openT, 0.86)),
        clicked: kpi(clickT, prev(clickT, 0.93)),
        unsubscribed: kpi(unsubT, prev(unsubT, 1.1)),
        revenue,
        orders,
        daily: cur.map((d, i) => ({ date: d.date, opens: openT[i], clicks: clickT[i] })),
        campaigns: campaigns.map(([campaign], i) => {
            const sentC = sentParts[i]
            const openRate = 34 + rand() * 14
            const clickRate = 2.5 + rand() * 4
            return {
                campaign,
                sent: sentC,
                openRate: round(openRate, 1),
                clickRate: round(clickRate, 1),
                unsubscribes: Math.round(sentC * (0.001 + rand() * 0.003)),
                orders: orderParts[i],
                revenue: round(orders ? (revenue * orderParts[i]) / orders : 0, 2),
            }
        }),
    }
}

/** The hour in the store's time zone, 0–23. */
function storeHour(now: Date): number {
    return Number(new Intl.DateTimeFormat("en-US", { timeZone: STORE_TIME_ZONE, hour: "numeric", hourCycle: "h23" }).format(now)) % 24
}

export function sampleInsights(period: Period, now = new Date()): Insights {
    const today = todayInStore(now)
    const rand = rng(hash(`${period.from}|${period.to}`))
    const curDaily = dailySeries(period.from, period.days, today, rand)
    const prevDaily = dailySeries(addDays(period.from, -period.days), period.days, today, rand)
    // Today only has the hours so far; compare with the same hours the day before.
    const hours = period.bucket === "hour" && period.to === today ? storeHour(now) + 1 : 24
    const cur = toBuckets(curDaily, period.bucket, hours)
    const prev = toBuckets(prevDaily, period.bucket, hours)
    const trafficReport = traffic(cur, rand)
    const salesReport = sales(cur, prev, rand)
    const productsReport = products(cur, rand)
    return {
        isSample: true,
        liveSections: [],
        period,
        overview: overview(cur, prev, rand),
        traffic: trafficReport,
        sales: salesReport,
        profit: profit(cur, prev, salesReport, productsReport),
        products: productsReport,
        inventory: inventory(period, productsReport),
        dealers: dealers(salesReport, rand),
        email: email(cur, trafficReport, rand),
        bookClub: bookClub(period, cur, rand),
        reading: reading(period, cur.length, rand),
        games: games(cur, rand),
        customers: customers(today, rand),
    }
}
