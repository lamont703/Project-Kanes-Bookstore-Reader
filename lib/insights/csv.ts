/**
 * CSV for Insights exports. Safe on server and client.
 *
 * Values are written raw, not as displayed ($1,234.50 becomes 1234.5, 12.5%
 * becomes 12.5), so Excel and Sheets treat them as numbers. A byte-order mark
 * makes Excel read the file as UTF-8 (the en dash and accents survive).
 */

import type { Column, Row } from "./types"

export const CSV_BOM = "﻿"

function cell(value: unknown): string {
    if (value === null || value === undefined) return ""
    const text = Array.isArray(value) ? value.join("; ") : String(value)
    // Quote anything with a comma, quote or line break, and anything Excel
    // would otherwise run as a formula.
    const safe = /^[=+\-@\t\r]/.test(text) && Number.isNaN(Number(text)) ? `'${text}` : text
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** yyyy-mm-ddThh → "yyyy-mm-dd hh:00", which Excel reads as a date-time. */
function csvValue(value: unknown, format: Column["format"]): unknown {
    if (format === "date" && typeof value === "string") {
        const m = /^(\d{4}-\d{2}-\d{2})T(\d{2})$/.exec(value)
        if (m) return `${m[1]} ${m[2]}:00`
    }
    return value
}

export function rowsToCsv(columns: Column[], rows: Row[]): string {
    const header = columns.map((c) => cell(c.format === "percent" ? `${c.label} (%)` : c.label)).join(",")
    const body = rows.map((r) => columns.map((c) => cell(csvValue(r[c.key], c.format))).join(","))
    return [header, ...body].join("\r\n")
}

/** "Revenue by day" → "revenue-by-day". */
export function slugify(text: string): string {
    return text
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60) || "insights"
}

// ------------------------------------------------------- whole-report export

const humanize = (key: string) =>
    key
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .replace(/^./, (c) => c.toUpperCase())
        .replace(/\bMrr\b/, "MRR")

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)
const isKpi = (v: unknown): v is { value: number; previous: number } =>
    isPlainObject(v) && typeof v.value === "number" && typeof v.previous === "number"

/**
 * A whole report as one CSV: a "Summary" block of its headline figures, then
 * one block per table, each with its own heading row. Generic over the report
 * shape, so new reports export without extra code.
 */
export function reportToCsv(title: string, periodLabel: string, report: Record<string, unknown>): string {
    const lines: string[] = [cell(title), cell(`Period: ${periodLabel}`), ""]
    const summary: string[] = []
    const tables: string[] = []

    for (const [key, value] of Object.entries(report)) {
        if (typeof value === "number" || typeof value === "string") {
            summary.push([cell(humanize(key)), cell(value), ""].join(","))
        } else if (isKpi(value)) {
            summary.push([cell(humanize(key)), cell(value.value), cell(value.previous)].join(","))
        } else if (Array.isArray(value) && value.length && isPlainObject(value[0])) {
            const keys = Array.from(new Set(value.flatMap((r) => Object.keys(r as object))))
            const columns: Column[] = keys.map((k) => ({ key: k, label: humanize(k), format: k === "date" ? "date" : undefined }))
            tables.push(cell(humanize(key)), rowsToCsv(columns, value as Row[]), "")
        } else if (isPlainObject(value)) {
            for (const [k, v] of Object.entries(value)) {
                if (isKpi(v)) summary.push([cell(humanize(k)), cell(v.value), cell(v.previous)].join(","))
                else if (typeof v === "number" || typeof v === "string") summary.push([cell(`${humanize(key)}: ${humanize(k)}`), cell(v), ""].join(","))
            }
        }
    }
    if (summary.length) lines.push("Summary", "Measure,This period,Previous period", ...summary, "")
    return [...lines, ...tables].join("\r\n")
}
