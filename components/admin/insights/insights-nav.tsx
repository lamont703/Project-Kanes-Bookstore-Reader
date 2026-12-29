"use client"

/**
 * The Insights tab bar, the reporting-period filter and the whole-report export.
 *
 * One filter row above everything it scopes. The period lives in the URL
 * (?range=day|week|month|quarter|year, or ?range=custom&from=…&to=…) so it
 * survives a reload, can be bookmarked, and is carried across tabs by every
 * tab link.
 *
 * Employees see only the tabs they may open (lib/roles.ts); the middleware
 * enforces the same rule, so hiding a tab here is presentation, not the gate.
 */

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Download } from "lucide-react"

import { cn } from "@/lib/utils"
import { PERIOD_OPTIONS, parsePeriod, todayInStore, type PeriodKey } from "@/lib/insights/types"
import { employeeCanAccess, isAdminRole, type UserRole } from "@/lib/roles"

/** In KD's order of priority, with the new reports placed beside their nearest neighbour. */
export const INSIGHTS_TABS = [
    { href: "/admin/insights", report: "overview", label: "Overview" },
    { href: "/admin/insights/traffic", report: "traffic", label: "Traffic" },
    { href: "/admin/insights/sales", report: "sales", label: "Sales" },
    { href: "/admin/insights/profit", report: "profit", label: "Profit" },
    { href: "/admin/insights/book-club", report: "book-club", label: "Book Club" },
    { href: "/admin/insights/products", report: "products", label: "Products" },
    { href: "/admin/insights/inventory", report: "inventory", label: "Inventory" },
    { href: "/admin/insights/customers", report: "customers", label: "Customers" },
    { href: "/admin/insights/dealers", report: "dealers", label: "Dealers" },
    { href: "/admin/insights/email", report: "email", label: "Email" },
    { href: "/admin/insights/games", report: "games", label: "Games" },
    { href: "/admin/insights/reading", report: "reading", label: "Reading" },
] as const

export function InsightsNav({ role }: { role: UserRole }) {
    const pathname = usePathname()
    const router = useRouter()
    const params = useSearchParams()
    const period = parsePeriod({
        range: params.get("range") ?? undefined,
        from: params.get("from") ?? undefined,
        to: params.get("to") ?? undefined,
    })
    const tabs = isAdminRole(role) ? INSIGHTS_TABS : INSIGHTS_TABS.filter((t) => employeeCanAccess(t.href))
    const current = tabs.find((t) => t.href === pathname)

    const [customOpen, setCustomOpen] = React.useState(period.key === "custom")
    const [from, setFrom] = React.useState(period.from)
    const [to, setTo] = React.useState(period.to)
    const today = todayInStore()

    // Keep the date boxes in step when the URL changes (back button, another tab).
    React.useEffect(() => {
        setFrom(period.from)
        setTo(period.to)
        if (period.key === "custom") setCustomOpen(true)
    }, [period.from, period.to, period.key])

    const choose = (key: PeriodKey) => {
        if (key === "custom") {
            setCustomOpen(true)
            return
        }
        setCustomOpen(false)
        router.push(`${pathname}?range=${key}`, { scroll: false })
    }

    const applyCustom = (e: React.FormEvent) => {
        e.preventDefault()
        if (!from || !to) return
        const [a, b] = from <= to ? [from, to] : [to, from]
        router.push(`${pathname}?range=custom&from=${a}&to=${b}`, { scroll: false })
    }

    const activeKey: PeriodKey = customOpen ? "custom" : period.key

    return (
        <div className="space-y-3 border-b border-border pb-3">
            <nav aria-label="Insights reports" className="-mx-1 flex gap-1 overflow-x-auto px-1">
                {tabs.map((tab) => {
                    const active = pathname === tab.href
                    return (
                        <Link
                            key={tab.href}
                            href={`${tab.href}?${period.query}`}
                            aria-current={active ? "page" : undefined}
                            className={cn(
                                "whitespace-nowrap rounded-md px-3 py-1.5 text-sm transition-colors",
                                active ? "bg-primary/15 font-medium text-primary" : "text-muted-foreground hover:bg-muted/40 hover:text-foreground",
                            )}
                        >
                            {tab.label}
                        </Link>
                    )
                })}
            </nav>

            <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Reporting period">
                    <div className="flex flex-wrap rounded-md border border-border p-0.5">
                        {PERIOD_OPTIONS.map((o) => (
                            <button
                                key={o.key}
                                type="button"
                                title={o.title}
                                aria-pressed={o.key === activeKey}
                                onClick={() => choose(o.key)}
                                className={cn(
                                    "rounded px-2.5 py-1 text-xs",
                                    o.key === activeKey ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                                )}
                            >
                                {o.label}
                            </button>
                        ))}
                    </div>
                    {customOpen ? (
                        <form onSubmit={applyCustom} className="flex flex-wrap items-center gap-2 text-xs">
                            <label className="flex items-center gap-1 text-muted-foreground">
                                From
                                <input
                                    type="date"
                                    value={from}
                                    max={today}
                                    onChange={(e) => setFrom(e.target.value)}
                                    className="rounded-md border border-border bg-background px-2 py-1 text-foreground [color-scheme:dark]"
                                />
                            </label>
                            <label className="flex items-center gap-1 text-muted-foreground">
                                To
                                <input
                                    type="date"
                                    value={to}
                                    max={today}
                                    onChange={(e) => setTo(e.target.value)}
                                    className="rounded-md border border-border bg-background px-2 py-1 text-foreground [color-scheme:dark]"
                                />
                            </label>
                            <button type="submit" className="rounded-md bg-primary px-3 py-1 font-medium text-primary-foreground hover:bg-primary/90">
                                Apply
                            </button>
                        </form>
                    ) : (
                        <span className="text-xs text-muted-foreground" aria-live="polite">
                            Showing {period.label}
                            {period.key !== "day" && ` (${period.from} to ${period.to})`}
                        </span>
                    )}
                </div>

                {current && (
                    <a
                        href={`/admin/insights/export/${current.report}?${period.query}`}
                        className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted/40 hover:text-foreground"
                        title="Download every figure and table on this report as a CSV file (opens in Excel)"
                    >
                        <Download className="size-3.5" aria-hidden="true" />
                        Export report (CSV)
                    </a>
                )}
            </div>
        </div>
    )
}
