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

export const RANGES = [7, 30, 90] as const
export type Range = (typeof RANGES)[number]

export function parseRange(value: string | string[] | undefined): Range {
    const n = Number(Array.isArray(value) ? value[0] : value)
    return (RANGES as readonly number[]).includes(n) ? (n as Range) : 30
}

/** A headline number, the same number for the previous period, and a daily trend. */
export interface Kpi {
    value: number
    previous: number
    trend: number[]
}

export interface DailyPoint {
    /** ISO date, yyyy-mm-dd. */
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
}

export interface SalesReport {
    revenue: Kpi
    orders: Kpi
    abandonedCarts: { count: number; value: number }
    funnel: FunnelStep[]
    dealerCodes: { orders: number; revenue: number; discount: number; newCustomers: number }
    paymentErrors: Row[]
    daily: DailyPoint[]
}

export interface ProductsReport {
    products: Row[]
    searches: Row[]
}

export interface BookClubReport {
    members: Kpi
    joins: Kpi
    cancellations: Kpi
    reactivations: Kpi
    failedPayments: number
    funnel: FunnelStep[]
    membersDaily: { date: string; members: number }[]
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
    /** True while the numbers are generated samples rather than tracked data. */
    isSample: boolean
    range: Range
    overview: OverviewReport
    traffic: TrafficReport
    sales: SalesReport
    products: ProductsReport
    bookClub: BookClubReport
    reading: ReadingReport
    games: GamesReport
    customers: CustomersReport
}
