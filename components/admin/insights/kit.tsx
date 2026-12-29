/**
 * Building blocks for the Insights pages: stat tiles, sparklines and the
 * HTML-drawn bar forms (ranked bars, funnel, segmented bar, meters).
 *
 * No hooks here, so these render on the server. Interactive pieces (charts,
 * sortable tables, the table-view toggle) are in chart-card.tsx and charts.tsx.
 *
 * Colours come from ./palette.ts, validated for the admin's near-black cards.
 * Values and labels always use text colours; series colour only ever sits on
 * a mark or a swatch beside the text.
 */

import { ArrowDownRight, ArrowUpRight, FlaskConical, Info, Minus } from "lucide-react"

import { cn } from "@/lib/utils"
import { formatHeadline, formatNumber, formatPercent, percentChange } from "@/lib/insights/format"
import type { FunnelStep, Kpi } from "@/lib/insights/types"
import { DEEMPHASIS, ORDINAL, SERIES, STATUS } from "./palette"

// ------------------------------------------------------------- structure

export function SampleBanner({ partial = false }: { partial?: boolean }) {
    return (
        <div className="flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
            <FlaskConical className="mt-0.5 size-4 shrink-0 text-amber-400" aria-hidden="true" />
            <p>
                <span className="font-semibold">Sample data.</span>{" "}
                {partial
                    ? "Nothing records this report's numbers yet, so they're made up to show how it will look. Overview, Traffic, Products and Customers show real numbers."
                    : "Tracking isn't switched on yet, so every number on these pages is made up to show how the reports will look. Real numbers appear once the tracker is live."}
            </p>
        </div>
    )
}

/** A short caveat about what a report can't know yet, shown above it. */
export function Note({ children }: { children: React.ReactNode }) {
    return (
        <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
            <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            <div className="space-y-1">{children}</div>
        </div>
    )
}

export function Section({ title, description, children, className }: { title: string; description?: string; children: React.ReactNode; className?: string }) {
    return (
        <section className={cn("space-y-3", className)}>
            <div>
                <h2 className="text-base font-semibold text-foreground">{title}</h2>
                {description && <p className="text-sm text-muted-foreground">{description}</p>}
            </div>
            {children}
        </section>
    )
}

export function Panel({ children, className }: { children: React.ReactNode; className?: string }) {
    return <div className={cn("rounded-xl border border-border bg-card/50 p-4 sm:p-5", className)}>{children}</div>
}

// --------------------------------------------------------------- figures

/**
 * Change against the previous period. Colour says good or bad, which depends
 * on the metric (more cancellations is bad); the arrow and the words carry
 * the same meaning so colour is never the only signal.
 */
export function Delta({ value, previous, upIsGood = true, periodLabel }: { value: number; previous: number; upIsGood?: boolean; periodLabel: string }) {
    const change = percentChange(value, previous)
    if (change === null) return <p className="text-xs text-muted-foreground">No earlier period to compare</p>
    const flat = Math.abs(change) < 0.5
    const good = flat ? null : change > 0 === upIsGood
    const Icon = flat ? Minus : change > 0 ? ArrowUpRight : ArrowDownRight
    return (
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <Icon
                className="size-3.5"
                style={{ color: good === null ? undefined : good ? STATUS.good : STATUS.critical }}
                aria-hidden="true"
            />
            <span className="font-medium text-foreground">
                {flat ? "No change" : `${change > 0 ? "+" : ""}${change.toFixed(1)}%`}
            </span>
            <span>vs previous {periodLabel}</span>
            <span className="sr-only">{good === null ? "" : good ? "(an improvement)" : "(a decline)"}</span>
        </p>
    )
}

/** A small trend line: the period in grey, today's point in the accent. */
export function Sparkline({ values, className }: { values: number[]; className?: string }) {
    if (values.length < 2) return null
    const w = 120
    const h = 32
    const min = Math.min(...values)
    const max = Math.max(...values)
    const span = max - min || 1
    const x = (i: number) => (i / (values.length - 1)) * (w - 6) + 3
    const y = (v: number) => h - 4 - ((v - min) / span) * (h - 8)
    const points = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")
    const last = values.length - 1
    return (
        <svg viewBox={`0 0 ${w} ${h}`} className={cn("h-8 w-[120px]", className)} aria-hidden="true">
            <polyline points={points} fill="none" stroke={DEEMPHASIS} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
            <circle cx={x(last)} cy={y(values[last])} r={4} fill={SERIES[0]} stroke="#0a0a0a" strokeWidth={2} />
        </svg>
    )
}

export function StatTile({
    label,
    kpi,
    kind = "number",
    upIsGood = true,
    periodLabel,
    hint,
}: {
    label: string
    kpi: Kpi
    kind?: "number" | "currency" | "percent"
    upIsGood?: boolean
    periodLabel: string
    hint?: string
}) {
    return (
        <Panel className="flex flex-col gap-2">
            <p className="text-sm text-muted-foreground" title={hint}>
                {label}
            </p>
            <div className="flex items-end justify-between gap-3">
                <p className="text-3xl font-semibold leading-none tracking-tight text-foreground">{formatHeadline(kpi.value, kind)}</p>
                <Sparkline values={kpi.trend} />
            </div>
            <Delta value={kpi.value} previous={kpi.previous} upIsGood={upIsGood} periodLabel={periodLabel} />
        </Panel>
    )
}

/** A plain number tile, for figures with no trend. */
export function FigureTile({ label, value, note }: { label: string; value: string; note?: string }) {
    return (
        <Panel className="flex flex-col gap-1.5">
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="text-3xl font-semibold leading-none tracking-tight text-foreground">{value}</p>
            {note && <p className="text-xs text-muted-foreground">{note}</p>}
        </Panel>
    )
}

// ------------------------------------------------------------ bar forms

/** Hover/focus tooltip for the HTML bars. The same text is the row's accessible name. */
function Tip({ text }: { text: string }) {
    return (
        <span
            role="tooltip"
            className="pointer-events-none absolute -top-9 left-0 z-10 hidden whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-lg group-hover:block group-focus-visible:block"
        >
            {text}
        </span>
    )
}

/**
 * Ranked horizontal bars, largest first, one colour. For comparing parts with
 * each other: sources, interests, segments.
 */
export function RankedBars({
    items,
    format = (n) => formatNumber(n),
}: {
    items: { label: string; value: number; detail?: string }[]
    format?: (n: number) => string
}) {
    const max = Math.max(...items.map((i) => i.value), 1)
    const sorted = [...items].sort((a, b) => b.value - a.value)
    return (
        <ul className="space-y-2.5">
            {sorted.map((item) => (
                <li
                    key={item.label}
                    tabIndex={0}
                    aria-label={`${item.label}: ${format(item.value)}${item.detail ? `, ${item.detail}` : ""}`}
                    className="group relative grid grid-cols-[minmax(0,10rem)_1fr] items-center gap-3 rounded outline-none sm:grid-cols-[minmax(0,13rem)_1fr]"
                >
                    <span className="truncate text-sm text-foreground" title={item.label}>
                        {item.label}
                    </span>
                    <span className="flex items-center gap-2">
                        <span className="h-4 rounded-r-[4px] transition-opacity group-hover:opacity-80" style={{ width: `${(item.value / max) * 85}%`, background: SERIES[0], minWidth: 2 }} />
                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{format(item.value)}</span>
                    </span>
                    <Tip text={`${item.label}: ${format(item.value)}${item.detail ? ` · ${item.detail}` : ""}`} />
                </li>
            ))}
        </ul>
    )
}

/**
 * A funnel: ordered stages, so an ordinal ramp (validated light → dark) rather
 * than separate colours. Each stage shows its count, its share of the first
 * stage, and how many dropped out since the stage before.
 */
export function FunnelBars({ steps }: { steps: FunnelStep[] }) {
    const first = steps[0]?.count || 1
    const ramp = ORDINAL.slice(0, steps.length)
    return (
        <ol className="space-y-3">
            {steps.map((s, i) => {
                const pct = (s.count / first) * 100
                const prev = i > 0 ? steps[i - 1].count : null
                const dropped = prev !== null ? prev - s.count : null
                const kept = prev ? (s.count / prev) * 100 : null
                return (
                    <li
                        key={s.step}
                        tabIndex={0}
                        aria-label={`${s.step}: ${formatNumber(s.count)}, ${formatPercent(pct)} of the first step${dropped !== null ? `, ${formatNumber(dropped)} dropped out` : ""}`}
                        className="group relative space-y-1 rounded outline-none"
                    >
                        <div className="flex items-baseline justify-between gap-3 text-sm">
                            <span className="text-foreground">
                                <span className="mr-2 text-muted-foreground">{i + 1}.</span>
                                {s.step}
                            </span>
                            <span className="tabular-nums text-foreground">{formatNumber(s.count)}</span>
                        </div>
                        <div className="h-5 w-full rounded-[4px] bg-muted/40">
                            <div className="h-5 rounded-[4px]" style={{ width: `${Math.max(pct, 0.6)}%`, background: ramp[i] }} />
                        </div>
                        {kept !== null && (
                            <p className="text-xs text-muted-foreground">
                                {formatPercent(kept)} continued from the step before · {formatNumber(dropped!)} dropped out
                            </p>
                        )}
                        <Tip text={`${s.step}: ${formatNumber(s.count)} (${formatPercent(pct)} of step 1)`} />
                    </li>
                )
            })}
        </ol>
    )
}

/**
 * One whole split into a few parts, read at a glance (tall segmented bar).
 * Each part prints its share where it fits; the legend names the parts.
 */
export function SegmentedBar({ parts }: { parts: { label: string; value: number }[] }) {
    const total = parts.reduce((a, p) => a + p.value, 0) || 1
    return (
        <div className="space-y-3">
            <div className="flex h-7 w-full gap-[2px]" role="img" aria-label={parts.map((p) => `${p.label} ${formatPercent((p.value / total) * 100, 0)}`).join(", ")}>
                {parts.map((p, i) => {
                    const share = (p.value / total) * 100
                    if (share <= 0) return null
                    return (
                        <div
                            key={p.label}
                            className="group relative flex items-center rounded-[4px] px-2 text-xs font-semibold text-white"
                            style={{ width: `${share}%`, background: SERIES[i] }}
                            title={`${p.label}: ${formatNumber(p.value)} (${formatPercent(share, 0)})`}
                        >
                            {share >= 9 ? formatPercent(share, 0) : null}
                        </div>
                    )
                })}
            </div>
            <Legend items={parts.map((p) => p.label)} />
        </div>
    )
}

export function Legend({ items }: { items: string[] }) {
    return (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {items.map((label, i) => (
                <li key={label} className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-sm" style={{ background: SERIES[i] }} aria-hidden="true" />
                    {label}
                </li>
            ))}
        </ul>
    )
}

/** A list of ratios, one per row, each against 100%. */
export function MeterList({ items }: { items: { label: string; value: number; note?: string }[] }) {
    return (
        <ul className="space-y-3">
            {items.map((item) => (
                <li key={item.label} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="truncate text-foreground">{item.label}</span>
                        <span className="tabular-nums text-foreground">{formatPercent(item.value, 0)}</span>
                    </div>
                    <div className="h-2 w-full rounded-full" style={{ background: "#13304f" }}>
                        <div className="h-2 rounded-full" style={{ width: `${Math.min(100, item.value)}%`, background: SERIES[0] }} />
                    </div>
                    {item.note && <p className="text-xs text-muted-foreground">{item.note}</p>}
                </li>
            ))}
        </ul>
    )
}
