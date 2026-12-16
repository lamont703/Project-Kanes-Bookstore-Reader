"use client"

/**
 * Time-series charts for Insights (Recharts).
 *
 * One measure per chart, one y-axis, always: visitors and revenue get two
 * charts rather than a shared plot with two scales. Lines are 2px; a single
 * series gets a 10% area wash; the grid is a solid hairline; hovering shows a
 * crosshair and the exact values.
 */

import * as React from "react"
import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"

import { formatCurrency, formatDay, formatNumber, formatTick } from "@/lib/insights/format"
import { AXIS_TEXT, GRID, SERIES, SURFACE } from "./palette"
import { Legend } from "./kit"

type Kind = "number" | "currency"

const fmt = (kind: Kind) => (n: number) => (kind === "currency" ? formatCurrency(n) : formatNumber(n))

function TooltipBox({
    active,
    payload,
    label,
    kind,
}: {
    active?: boolean
    payload?: { name?: string; value?: number; color?: string; dataKey?: string }[]
    label?: string
    kind: Kind
}) {
    if (!active || !payload?.length) return null
    return (
        <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-lg">
            <p className="mb-1 font-medium text-popover-foreground">{label ? formatDay(label) : ""}</p>
            {payload.map((p) => (
                <p key={String(p.dataKey)} className="flex items-center gap-2 text-muted-foreground">
                    <span className="size-2 rounded-full" style={{ background: p.color }} aria-hidden="true" />
                    {payload.length > 1 && <span>{p.name}</span>}
                    <span className="ml-auto font-medium tabular-nums text-popover-foreground">{fmt(kind)(Number(p.value))}</span>
                </p>
            ))}
        </div>
    )
}

/** Round axis steps (1, 2, 2.5 or 5 × 10ⁿ) from zero to just above the largest value. */
function niceTicks(values: number[], count = 4): number[] {
    const max = Math.max(0, ...values)
    if (max === 0) return [0, 1]
    const raw = max / count
    const mag = 10 ** Math.floor(Math.log10(raw))
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!
    const top = Math.ceil(max / step) * step
    return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => +(i * step).toFixed(6))
}

const axisProps = {
    stroke: GRID,
    tick: { fill: AXIS_TEXT, fontSize: 11 },
    tickLine: false,
} as const

/** A single measure over time: line with a light area wash. */
export function TrendChart({
    data,
    dataKey,
    name,
    kind = "number",
    height = 220,
}: {
    data: Record<string, number | string>[]
    dataKey: string
    name: string
    kind?: Kind
    height?: number
}) {
    const id = React.useId().replace(/:/g, "")
    const ticks = niceTicks(data.map((d) => Number(d[dataKey]) || 0))
    return (
        <div style={{ height }} role="img" aria-label={`${name} over time. Switch to Table for the exact numbers.`}>
            <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                    <defs>
                        <linearGradient id={`wash-${id}`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={SERIES[0]} stopOpacity={0.14} />
                            <stop offset="100%" stopColor={SERIES[0]} stopOpacity={0.04} />
                        </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke={GRID} />
                    <XAxis dataKey="date" {...axisProps} tickFormatter={formatDay} minTickGap={28} />
                    <YAxis {...axisProps} axisLine={false} width={kind === "currency" ? 56 : 44} ticks={ticks} domain={[0, ticks[ticks.length - 1]]} tickFormatter={(n: number) => formatTick(n, kind)} />
                    <Tooltip
                        cursor={{ stroke: AXIS_TEXT, strokeWidth: 1 }}
                        content={(props) => <TooltipBox {...(props as object)} kind={kind} />}
                    />
                    <Area
                        type="monotone"
                        dataKey={dataKey}
                        name={name}
                        stroke={SERIES[0]}
                        strokeWidth={2}
                        fill={`url(#wash-${id})`}
                        activeDot={{ r: 5, fill: SERIES[0], stroke: SURFACE, strokeWidth: 2 }}
                        dot={false}
                        isAnimationActive={false}
                    />
                </AreaChart>
            </ResponsiveContainer>
        </div>
    )
}

/** Several series of the same measure over time, e.g. plays per game. Up to three. */
export function MultiLineChart({
    data,
    series,
    kind = "number",
    height = 240,
}: {
    data: Record<string, number | string>[]
    series: string[]
    kind?: Kind
    height?: number
}) {
    const ticks = niceTicks(data.flatMap((d) => series.map((s) => Number(d[s]) || 0)))
    return (
        <div className="space-y-3">
            <div style={{ height }} role="img" aria-label={`${series.join(", ")} over time. Switch to Table for the exact numbers.`}>
                <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                        <CartesianGrid vertical={false} stroke={GRID} />
                        <XAxis dataKey="date" {...axisProps} tickFormatter={formatDay} minTickGap={28} />
                        <YAxis {...axisProps} axisLine={false} width={44} ticks={ticks} domain={[0, ticks[ticks.length - 1]]} tickFormatter={(n: number) => formatTick(n, kind)} />
                        <Tooltip
                            cursor={{ stroke: AXIS_TEXT, strokeWidth: 1 }}
                            content={(props) => <TooltipBox {...(props as object)} kind={kind} />}
                        />
                        {series.slice(0, SERIES.length).map((s, i) => (
                            <Line
                                key={s}
                                type="monotone"
                                dataKey={s}
                                name={s}
                                stroke={SERIES[i]}
                                strokeWidth={2}
                                dot={false}
                                activeDot={{ r: 5, fill: SERIES[i], stroke: SURFACE, strokeWidth: 2 }}
                                isAnimationActive={false}
                            />
                        ))}
                    </LineChart>
                </ResponsiveContainer>
            </div>
            <Legend items={series.slice(0, SERIES.length)} />
        </div>
    )
}
