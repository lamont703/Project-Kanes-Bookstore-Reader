"use client"

/**
 * A titled card holding a chart, with a Chart / Table switch so every value
 * can be read as text (and by screen readers), and a sortable table used both
 * for that table view and for the reports that are tables to begin with.
 *
 * Both can download what they show as CSV (opens in Excel): every row, not
 * just the ones on screen, with raw numbers rather than formatted text.
 */

import * as React from "react"
import { ArrowDown, ArrowUp, BarChart3, Download, Table2 } from "lucide-react"

import { cn } from "@/lib/utils"
import { CSV_BOM, rowsToCsv, slugify } from "@/lib/insights/csv"
import { formatCell } from "@/lib/insights/format"
import type { Column, Row } from "@/lib/insights/types"

const NUMERIC = new Set(["number", "currency", "percent", "minutes"])

function downloadCsv(name: string, columns: Column[], rows: Row[]) {
    const blob = new Blob([CSV_BOM + rowsToCsv(columns, rows)], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${slugify(name)}-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
}

export function ExportCsvButton({ name, columns, rows, className }: { name: string; columns: Column[]; rows: Row[]; className?: string }) {
    return (
        <button
            type="button"
            onClick={() => downloadCsv(name, columns, rows)}
            title={`Download “${name}” as a CSV file (opens in Excel)`}
            className={cn(
                "inline-flex shrink-0 items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-muted/40 hover:text-foreground",
                className,
            )}
        >
            <Download className="size-3.5" aria-hidden="true" />
            CSV
            <span className="sr-only">: export {name}</span>
        </button>
    )
}

export function DataTable({
    columns,
    rows,
    initialSort,
    maxRows,
    caption,
    exportName,
}: {
    columns: Column[]
    rows: Row[]
    /** Name for a CSV button above the table (and its file name). No button without it. */
    exportName?: string
    /** Column key to sort by at first (descending for numbers). */
    initialSort?: string
    /** Show this many rows, with a "Show all" button for the rest. */
    maxRows?: number
    caption?: string
}) {
    const [sort, setSort] = React.useState<{ key: string; dir: "asc" | "desc" } | null>(
        initialSort ? { key: initialSort, dir: "desc" } : null,
    )
    const [expanded, setExpanded] = React.useState(false)

    const sorted = React.useMemo(() => {
        if (!sort) return rows
        const col = columns.find((c) => c.key === sort.key)
        const numeric = col?.format && NUMERIC.has(col.format)
        return [...rows].sort((a, b) => {
            const av = a[sort.key]
            const bv = b[sort.key]
            const cmp = numeric ? Number(av ?? 0) - Number(bv ?? 0) : String(av ?? "").localeCompare(String(bv ?? ""))
            return sort.dir === "asc" ? cmp : -cmp
        })
    }, [rows, columns, sort])

    const shown = maxRows && !expanded ? sorted.slice(0, maxRows) : sorted

    const toggleSort = (key: string, numeric: boolean) =>
        setSort((s) => (s?.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: numeric ? "desc" : "asc" }))

    return (
        <div className="overflow-x-auto">
            {exportName && (
                <div className="mb-2 flex justify-end">
                    <ExportCsvButton name={exportName} columns={columns} rows={sorted} />
                </div>
            )}
            <table className="w-full min-w-[32rem] border-collapse text-sm">
                {caption && <caption className="sr-only">{caption}</caption>}
                <thead>
                    <tr className="border-b border-border">
                        {columns.map((c) => {
                            const numeric = !!c.format && NUMERIC.has(c.format)
                            const active = sort?.key === c.key
                            return (
                                <th
                                    key={c.key}
                                    scope="col"
                                    aria-sort={active ? (sort!.dir === "asc" ? "ascending" : "descending") : "none"}
                                    className={cn("px-2 py-2 font-medium text-muted-foreground", numeric ? "text-right" : "text-left")}
                                >
                                    <button
                                        type="button"
                                        onClick={() => toggleSort(c.key, numeric)}
                                        title={c.hint}
                                        className={cn("inline-flex items-center gap-1 hover:text-foreground", numeric && "flex-row-reverse", active && "text-foreground")}
                                    >
                                        {c.label}
                                        {active && (sort!.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                                    </button>
                                </th>
                            )
                        })}
                    </tr>
                </thead>
                <tbody>
                    {shown.map((row, i) => (
                        <tr key={i} className="border-b border-border/50 last:border-0 hover:bg-muted/20">
                            {columns.map((c) => {
                                const numeric = !!c.format && NUMERIC.has(c.format)
                                const value = row[c.key]
                                return (
                                    <td key={c.key} className={cn("px-2 py-2 text-foreground", numeric && "text-right tabular-nums")}>
                                        {c.format === "tags" && Array.isArray(value) ? (
                                            <span className="flex flex-wrap gap-1">
                                                {value.map((t) => (
                                                    <span key={t} className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                                                        {t}
                                                    </span>
                                                ))}
                                            </span>
                                        ) : (
                                            formatCell(value, c.format)
                                        )}
                                    </td>
                                )
                            })}
                        </tr>
                    ))}
                </tbody>
            </table>
            {maxRows && sorted.length > maxRows && (
                <button type="button" onClick={() => setExpanded((e) => !e)} className="mt-2 text-xs font-medium text-primary hover:underline">
                    {expanded ? "Show fewer" : `Show all ${sorted.length}`}
                </button>
            )}
        </div>
    )
}

export function ChartCard({
    title,
    description,
    table,
    children,
    className,
}: {
    title: string
    description?: string
    /** The same numbers as a table, for the Table view. */
    table?: { columns: Column[]; rows: Row[] }
    children: React.ReactNode
    className?: string
}) {
    const [view, setView] = React.useState<"chart" | "table">("chart")
    return (
        <div className={cn("rounded-xl border border-border bg-card/50 p-4 sm:p-5", className)}>
            <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                    <h3 className="text-sm font-semibold text-foreground">{title}</h3>
                    {description && <p className="text-xs text-muted-foreground">{description}</p>}
                </div>
                {table && (
                    <div className="flex shrink-0 items-center gap-2">
                    <ExportCsvButton name={title} columns={table.columns} rows={table.rows} />
                    <div className="flex shrink-0 rounded-md border border-border p-0.5" role="group" aria-label="View as">
                        {(["chart", "table"] as const).map((v) => {
                            const Icon = v === "chart" ? BarChart3 : Table2
                            return (
                                <button
                                    key={v}
                                    type="button"
                                    aria-pressed={view === v}
                                    onClick={() => setView(v)}
                                    className={cn(
                                        "flex items-center gap-1 rounded px-2 py-1 text-xs",
                                        view === v ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground",
                                    )}
                                >
                                    <Icon className="size-3.5" aria-hidden="true" />
                                    {v === "chart" ? "Chart" : "Table"}
                                </button>
                            )
                        })}
                    </div>
                    </div>
                )}
            </div>
            {view === "table" && table ? <DataTable columns={table.columns} rows={table.rows} caption={title} /> : children}
        </div>
    )
}
