"use client"

/**
 * The Insights tab bar and date-range filter.
 *
 * One filter row above everything it scopes. The range lives in the URL
 * (?range=7|30|90) so it survives a reload, can be bookmarked, and is carried
 * across tabs by every tab link.
 */

import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"

import { cn } from "@/lib/utils"
import { RANGES, parseRange } from "@/lib/insights/types"

export const INSIGHTS_TABS = [
    { href: "/admin/insights", label: "Overview" },
    { href: "/admin/insights/traffic", label: "Traffic" },
    { href: "/admin/insights/sales", label: "Sales" },
    { href: "/admin/insights/products", label: "Products" },
    { href: "/admin/insights/book-club", label: "Book Club" },
    { href: "/admin/insights/reading", label: "Reading" },
    { href: "/admin/insights/games", label: "Games" },
    { href: "/admin/insights/customers", label: "Customers" },
] as const

export function InsightsNav() {
    const pathname = usePathname()
    const router = useRouter()
    const params = useSearchParams()
    const range = parseRange(params.get("range") ?? undefined)

    return (
        <div className="flex flex-col gap-3 border-b border-border pb-3 lg:flex-row lg:items-center lg:justify-between">
            <nav aria-label="Insights reports" className="-mx-1 flex gap-1 overflow-x-auto px-1">
                {INSIGHTS_TABS.map((tab) => {
                    const active = pathname === tab.href
                    return (
                        <Link
                            key={tab.href}
                            href={`${tab.href}?range=${range}`}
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

            <div className="flex shrink-0 items-center gap-2" role="group" aria-label="Date range">
                <span className="text-xs text-muted-foreground">Last</span>
                <div className="flex rounded-md border border-border p-0.5">
                    {RANGES.map((r) => (
                        <button
                            key={r}
                            type="button"
                            aria-pressed={r === range}
                            onClick={() => router.push(`${pathname}?range=${r}`, { scroll: false })}
                            className={cn(
                                "rounded px-2.5 py-1 text-xs",
                                r === range ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                            )}
                        >
                            {r} days
                        </button>
                    ))}
                </div>
            </div>
        </div>
    )
}
