/**
 * The shape of every Insights report.
 *
 * Pages and charts are written against these types only. Today they are filled
 * by ./sample.ts; once the analytics tables exist (docs/first-party-analytics-plan.md
 * §4), ./index.ts swaps to real queries returning the same shapes and nothing
 * in the UI changes.
 *
 * Everything here is plain data (no functions, no Dates) so it can be passed
 * from a server page straight into client chart components.
 */

// ----------------------------------------------------------------- periods

/**
 * The reporting periods KD asked for. Each is a rolling window ending today,
 * except "custom", which takes `from` and `to` dates from the URL.
 *
 * URL: ?range=day|week|month|quarter|year, or ?range=custom&from=yyyy-mm-dd&to=yyyy-mm-dd.
 * The old ?range=7|30|90 links still work (week, month, quarter).
 */
export const PERIOD_KEYS = ["day", "week", "month", "quarter", "year", "custom"] as const
export type PeriodKey = (typeof PERIOD_KEYS)[number]

export const PERIOD_OPTIONS: { key: PeriodKey; label: string; title: string }[] = [
    { key: "day", label: "Daily", title: "Today" },
    { key: "week", label: "Weekly", title: "Last 7 days" },
    { key: "month", label: "Monthly", title: "Last 30 days" },
    { key: "quarter", label: "Quarterly", title: "Last 90 days" },
    { key: "year", label: "Yearly", title: "Last 12 months" },
    { key: "custom", label: "Custom", title: "Pick your own dates" },
]

const ROLLING_DAYS: Record<Exclude<PeriodKey, "custom">, number> = { day: 1, week: 7, month: 30, quarter: 90, year: 365 }

/** Longest custom period, so a typo can't ask for a century of data. */
export const MAX_CUSTOM_DAYS = 731

/** "Today" is the store's day, not the server's (UTC) day. */
export const STORE_TIME_ZONE = "America/New_York"

/** How a period's charts are bucketed: by hour for one day, by day up to ~3 months, by week beyond. */
export type Bucket = "hour" | "day" | "week"

export interface Period {
    key: PeriodKey
    /** First and last day, inclusive, yyyy-mm-dd in the store's time zone. */
    from: string
    to: string
    days: number
    bucket: Bucket
    /** For headlines: "today", "last 30 days", "Nov 3 – Dec 2, 2026". */
    label: string
    /** For comparisons: "vs previous {compareLabel}". */
    compareLabel: string
    /** For chart titles: "Visitors by {bucketNoun}". */
    bucketNoun: string
    /** The query string that reproduces this period, without the leading "?". */
    query: string
}

export function todayInStore(now = new Date()): string {
    return new Intl.DateTimeFormat("en-CA", { timeZone: STORE_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now)
}

const DAY_MS = 86_400_000
const toMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`)
export const addDays = (iso: string, n: number) => new Date(toMs(iso) + n * DAY_MS).toISOString().slice(0, 10)
export const daysBetween = (from: string, to: string) => Math.round((toMs(to) - toMs(from)) / DAY_MS)
const isIsoDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(toMs(v))

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

function shortDate(iso: string, withYear: boolean) {
    return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        ...(withYear ? { year: "numeric" } : {}),
        timeZone: "UTC",
    })
}

/** The URL search params a page passes to parsePeriod. */
export type PeriodParams = { range?: string | string[]; from?: string | string[]; to?: string | string[] }

export function parsePeriod(params: PeriodParams, now = new Date()): Period {
    const today = todayInStore(now)
    const legacy: Record<string, PeriodKey> = { "7": "week", "30": "month", "90": "quarter" }
    const raw = first(params.range) ?? "month"
    let key: PeriodKey = (PERIOD_KEYS as readonly string[]).includes(raw) ? (raw as PeriodKey) : (legacy[raw] ?? "month")

    let from: string
    let to: string
    if (key === "custom") {
        const f = first(params.from)
        const t = first(params.to)
        if (isIsoDate(f) && isIsoDate(t)) {
            // Swap a back-to-front pair, never go past today, cap the length.
            const [lo, hi] = f <= t ? [f, t] : [t, f]
            to = hi > today ? today : hi
            from = lo > to ? to : lo
            if (daysBetween(from, to) + 1 > MAX_CUSTOM_DAYS) from = addDays(to, -(MAX_CUSTOM_DAYS - 1))
        } else {
            key = "month"
            to = today
            from = addDays(today, -29)
        }
    } else {
        to = today
        from = addDays(today, -(ROLLING_DAYS[key] - 1))
    }

    const days = daysBetween(from, to) + 1
    const bucket: Bucket = days === 1 ? "hour" : days <= 92 ? "day" : "week"
    const sameYear = from.slice(0, 4) === to.slice(0, 4)
    const label =
        key === "day"
            ? "today"
            : key === "year"
              ? "last 12 months"
              : key === "custom"
                ? days === 1
                    ? shortDate(from, true)
                    : `${shortDate(from, !sameYear)} – ${shortDate(to, true)}`
                : `last ${days} days`
    const compareLabel = days === 1 ? "day" : key === "year" ? "12 months" : `${days} days`
    const query = key === "custom" ? `range=custom&from=${from}&to=${to}` : `range=${key}`
    return { key, from, to, days, bucket, label, compareLabel, bucketNoun: bucket, query }
}

/** A headline number, the same number for the previous period, and its trend by bucket. */
export interface Kpi {
    value: number
    previous: number
    trend: number[]
}

/**
 * One point of a time series: an hour, a day or a week, depending on the
 * period's bucket. `date` is yyyy-mm-ddThh for an hour, else yyyy-mm-dd (the
 * first day of the week, for a week).
 */
export interface DailyPoint {
    date: string
    visitors: number
    sessions: number
    orders: number
    revenue: number
}

export interface FunnelStep {
    step: string
    count: number
}

/** Formats a table column knows how to render. */
export type ColumnFormat = "text" | "number" | "currency" | "percent" | "minutes" | "date" | "tags"

export interface Column {
    key: string
    label: string
    format?: ColumnFormat
    /** Extra explanation shown under the heading as a tooltip. */
    hint?: string
}

export type Row = Record<string, string | number | string[] | null>

// ---------------------------------------------------------------- reports

export interface OverviewReport {
    kpis: {
        visitors: Kpi
        sessions: Kpi
        orders: Kpi
        revenue: Kpi
        conversionRate: Kpi
        averageOrderValue: Kpi
    }
    daily: DailyPoint[]
    newVsReturning: { newVisitors: number; returning: number }
    devices: { label: string; value: number }[]
    topPages: Row[]
    topCities: Row[]
}

export interface TrafficReport {
    sources: Row[]
    campaigns: Row[]
    landingPages: Row[]
    /** What people typed in the site search, and how many results they got. */
    searches: Row[]
    totalSearches: number
}

export interface SalesReport {
    revenue: Kpi
    orders: Kpi
    abandonedCarts: { count: number; value: number }
    funnel: FunnelStep[]
    dealerCodes: { orders: number; revenue: number; discount: number; newCustomers: number }
    paymentErrors: Row[]
    daily: DailyPoint[]
    /** Revenue split into the store's four lines of business. */
    revenueByLine: Row[]
    /** First-time vs returning buyers in the period. */
    customerMix: Row[]
}

export interface ProductsReport {
    products: Row[]
}

export interface ProfitReport {
    revenue: Kpi
    cost: Kpi
    profit: Kpi
    /** Profit ÷ revenue, as a percentage. */
    margin: { value: number; previous: number }
    byLine: Row[]
    byProduct: Row[]
}

export interface InventoryReport {
    unitsOnHand: number
    /** Units on hand × selling price. At cost once product costs are stored. */
    retailValue: number
    lowStock: number
    slowMoving: number
    items: Row[]
}

export interface DealersReport {
    orders: number
    sales: number
    discount: number
    /** Placeholder rate until KD sets the real one. */
    commissionRate: number
    commission: number
    newCustomers: number
    dealers: Row[]
}

export interface EmailReport {
    sent: Kpi
    opened: Kpi
    clicked: Kpi
    unsubscribed: Kpi
    revenue: number
    orders: number
    daily: { date: string; opens: number; clicks: number }[]
    campaigns: Row[]
}

export interface BookClubReport {
    members: Kpi
    joins: Kpi
    cancellations: Kpi
    reactivations: Kpi
    failedPayments: number
    funnel: FunnelStep[]
    membersDaily: { date: string; members: number }[]
    /** Monthly recurring revenue: active members × the monthly fee. */
    mrr: Kpi
    mrrDaily: { date: string; mrr: number }[]
    monthlyFee: number
    cancelReasons: Row[]
}

export interface ReadingReport {
    readers: Kpi
    minutesRead: Kpi
    books: Row[]
}

export interface GamesReport {
    plays: Kpi
    players: Kpi
    wentOnToShop: number
    games: Row[]
    daily: { date: string; [game: string]: number | string }[]
    gameNames: string[]
}

export interface CustomersReport {
    segments: Row[]
    customers: Row[]
    interests: { label: string; value: number }[]
}

export interface Insights {
    /** True while any report is generated samples rather than tracked data. */
    isSample: boolean
    /** The reports that hold real numbers (lib/insights/live.ts). Every other report is sample. */
    liveSections: ("overview" | "traffic" | "products" | "customers")[]
    period: Period
    overview: OverviewReport
    traffic: TrafficReport
    sales: SalesReport
    profit: ProfitReport
    products: ProductsReport
    inventory: InventoryReport
    dealers: DealersReport
    email: EmailReport
    bookClub: BookClubReport
    reading: ReadingReport
    games: GamesReport
    customers: CustomersReport
}
