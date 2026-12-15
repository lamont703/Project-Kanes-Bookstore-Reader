/**
 * Sample Insights data, generated rather than tracked.
 *
 * This lets the whole Insights section be built, reviewed and shown to KD
 * before any analytics tables exist. It is deterministic (seeded per range), so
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
    CustomersReport,
    DailyPoint,
    GamesReport,
    Insights,
    Kpi,
    OverviewReport,
    ProductsReport,
    Range,
    ReadingReport,
    Row,
    SalesReport,
    TrafficReport,
} from "./types"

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

const round = (n: number, dp = 0) => Math.round(n * 10 ** dp) / 10 ** dp
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

function isoDay(daysAgo: number): string {
    const d = new Date()
    d.setUTCHours(12, 0, 0, 0)
    d.setUTCDate(d.getUTCDate() - daysAgo)
    return d.toISOString().slice(0, 10)
}

function kpi(current: number[], previous: number[], mode: "sum" | "mean" = "sum"): Kpi {
    const agg = (xs: number[]) => (mode === "sum" ? sum(xs) : sum(xs) / Math.max(1, xs.length))
    return { value: round(agg(current), 2), previous: round(agg(previous), 2), trend: current.map((v) => round(v, 2)) }
}

/** Split a whole into parts by weight, as integers that add back up to the whole. */
function split(total: number, weights: number[]): number[] {
    const w = sum(weights)
    const parts = weights.map((x) => Math.floor((total * x) / w))
    parts[0] += total - sum(parts)
    return parts
}

// -------------------------------------------------------------- the traffic

/** Daily traffic for `days` days ending `offset` days ago. */
function dailySeries(days: number, offset: number, rand: () => number): DailyPoint[] {
    const out: DailyPoint[] = []
    for (let i = days - 1; i >= 0; i--) {
        const daysAgo = i + offset
        const d = new Date(isoDay(daysAgo))
        const weekday = d.getUTCDay()
        // Weekends busier, a gentle upward trend, and noise.
        const weekend = weekday === 0 || weekday === 6 ? 1.22 : weekday === 5 ? 1.1 : 1
        const growth = 1 + (120 - daysAgo) * 0.0018
        const visitors = Math.round(300 * weekend * growth * (0.85 + rand() * 0.3))
        const sessions = Math.round(visitors * (1.18 + rand() * 0.12))
        const orders = Math.max(0, Math.round(sessions * (0.017 + rand() * 0.01)))
        const revenue = round(orders * (21 + rand() * 9), 2)
        out.push({ date: isoDay(daysAgo), visitors, sessions, orders, revenue })
    }
    return out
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
        searches: [
            ["kane", 0.031, 6],
            ["book club", 0.018, 2],
            ["sci fi", 0.014, 9],
            ["t shirt", 0.011, 3],
            ["candle", 0.009, 2],
            ["somes", 0.007, 3],
            ["audiobook", 0.004, 0],
        ].map(([term, share, results]) => ({
            term: term as string,
            searches: Math.round(sessions * (share as number)),
            results: results as number,
        })),
    }
}

function bookClub(range: Range, cur: DailyPoint[], rand: () => number): BookClubReport {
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
    const cancels = Math.round(joins * 0.6)
    const reactivations = Math.max(1, Math.round(range * 0.05))
    const trendOf = (total: number) => split(total, Array.from({ length: range }, () => 0.5 + rand()))
    const joinsByDay = trendOf(joins)
    const cancelsByDay = trendOf(cancels)
    const backByDay = trendOf(reactivations)
    const net = joinsByDay.map((j, i) => j - cancelsByDay[i] + backByDay[i])
    let m = endMembers - sum(net)
    const startMembers = m
    const membersDaily = net.map((n, i) => {
        m += n
        return { date: isoDay(range - 1 - i), members: m }
    })
    return {
        members: { value: endMembers, previous: startMembers, trend: membersDaily.map((d) => d.members) },
        joins: { value: joins, previous: Math.round(joins * 0.86), trend: joinsByDay },
        cancellations: { value: cancels, previous: Math.round(cancels * 1.15), trend: cancelsByDay },
        reactivations: { value: reactivations, previous: Math.max(1, reactivations - 1), trend: backByDay },
        failedPayments: Math.round(range * 0.09),
        funnel: [
            { step: "Viewed Book Club page", count: viewed },
            { step: "Opened join form", count: opened },
            { step: "Picked free books", count: picked },
            { step: "Entered size & address", count: details },
            { step: "Paid $49.99", count: paid },
        ],
        membersDaily,
        cancelReasons: [
            { reason: "Missed monthly payment", members: Math.round(cancels * 0.55) },
            { reason: "Cancelled from dashboard", members: Math.round(cancels * 0.35) },
            { reason: "Card expired", members: Math.round(cancels * 0.1) },
        ],
    }
}

function reading(range: Range, rand: () => number): ReadingReport {
    const books: [string, number, number, number][] = [
        ["Sample book A", 64, 71, 22],
        ["Sample book B", 51, 58, 18],
        ["Sample book E", 38, 82, 26],
        ["Sample book C", 33, 44, 15],
        ["Sample book F", 21, 63, 19],
        ["Sample book G", 12, 27, 9],
    ]
    const scale = range / 30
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
    const trend = split(minutes, Array.from({ length: range }, () => 0.6 + rand()))
    return {
        readers: { value: readers, previous: Math.round(readers * 0.91), trend: split(readers, trend.map((t) => t + 1)) },
        minutesRead: { value: minutes, previous: Math.round(minutes * 0.88), trend },
        books: rows,
    }
}

function games(range: Range, cur: DailyPoint[], rand: () => number): GamesReport {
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

function customers(rand: () => number): CustomersReport {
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
            lastVisit: isoDay(Math.floor(rand() * 40)),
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

export function sampleInsights(range: Range): Insights {
    const rand = rng(range * 7919)
    const cur = dailySeries(range, 0, rand)
    const prev = dailySeries(range, range, rand)
    return {
        isSample: true,
        range,
        overview: overview(cur, prev, rand),
        traffic: traffic(cur, rand),
        sales: sales(cur, prev, rand),
        products: products(cur, rand),
        bookClub: bookClub(range, cur, rand),
        reading: reading(range, rand),
        games: games(range, cur, rand),
        customers: customers(rand),
    }
}
