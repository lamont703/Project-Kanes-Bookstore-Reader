/** Number formatting for Insights. Safe on server and client. */

import type { ColumnFormat } from "./types"

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })
const usdCompact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 })
const int = new Intl.NumberFormat("en-US")
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 })

export const formatCurrency = (n: number) => usd.format(n)
export const formatNumber = (n: number) => int.format(Math.round(n))
export const formatPercent = (n: number, dp = 1) => `${n.toFixed(dp)}%`

/** Stat-tile values: full under 10,000, compact above (12.9K, $4.2K). */
export function formatHeadline(n: number, kind: "number" | "currency" | "percent"): string {
    if (kind === "percent") return formatPercent(n, 2)
    if (kind === "currency") return Math.abs(n) >= 10_000 ? usdCompact.format(n) : usd.format(n)
    return Math.abs(n) >= 10_000 ? compact.format(n) : int.format(Math.round(n))
}

/** Axis ticks: full under 10,000, compact above; one style per axis. */
export function formatTick(n: number, kind: "number" | "currency" = "number"): string {
    if (kind === "currency") return n >= 10_000 ? usdCompact.format(n) : `$${int.format(Math.round(n))}`
    return n >= 10_000 ? compact.format(n) : int.format(n)
}

/**
 * A time-series point's label: "Dec 15" for a day or week, "2 PM" for an hour
 * (yyyy-mm-ddThh).
 */
export function formatDay(iso: string): string {
    const hour = /T(\d{2})$/.exec(iso)
    if (hour) {
        const h = Number(hour[1])
        return `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`
    }
    const d = new Date(`${iso}T12:00:00Z`)
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
}

/** The column heading for a period's time points. */
export function bucketHeading(bucket: string): string {
    return bucket === "hour" ? "Hour" : bucket === "week" ? "Week of" : "Day"
}

export function formatCell(value: unknown, format: ColumnFormat = "text"): string {
    if (value === null || value === undefined || value === "") return "—"
    switch (format) {
        case "number":
            return formatNumber(Number(value))
        case "currency":
            return formatCurrency(Number(value))
        case "percent":
            return formatPercent(Number(value))
        case "minutes":
            return `${Number(value).toFixed(1)} min`
        case "date":
            return formatDay(String(value))
        case "tags":
            return Array.isArray(value) ? value.join(", ") : String(value)
        default:
            return String(value)
    }
}

/** Percentage change, or null when there is nothing to compare against. */
export function percentChange(value: number, previous: number): number | null {
    if (!previous) return null
    return ((value - previous) / previous) * 100
}
