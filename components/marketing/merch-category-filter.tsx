"use client"

import { useEffect, useState } from "react"
import { cn } from "@/lib/utils"
import { track } from "@/lib/analytics/track"

export interface MerchCategorySection {
    /** merch_categories.name — also the value written to ?category= */
    key: string
    label: string
    count: number
    /** The section as the server rendered it (heading + tile grid). */
    content: React.ReactNode
}

const ALL = "all"

/**
 * The category bar at the top of /morefunk.
 *
 * Filtering happens here in the browser rather than on the server so the page
 * keeps its 5-minute cache (`revalidate = 300`): reading searchParams on the
 * server would make every visit a fresh render. The server still renders every
 * section, so the whole collection is in the HTML for search engines and for
 * anyone without JavaScript.
 *
 * The choice is mirrored into ?category=<key> with replaceState, so a filtered
 * view can be shared or bookmarked without piling up history entries. It's read
 * from window.location rather than useSearchParams, which would force a
 * Suspense boundary on an otherwise static page.
 */
export function MerchCategoryFilter({ sections }: { sections: MerchCategorySection[] }) {
    const [active, setActive] = useState<string>(ALL)

    useEffect(() => {
        const requested = new URLSearchParams(window.location.search).get("category")
        if (requested && sections.some((s) => s.key === requested)) setActive(requested)
    }, [sections])

    function choose(key: string) {
        setActive(key)
        const url = new URL(window.location.href)
        if (key === ALL) url.searchParams.delete("category")
        else url.searchParams.set("category", key)
        window.history.replaceState(window.history.state, "", url)
        // replaceState is not a navigation, so the page-view tracker never sees this.
        track(key === ALL ? "list_view" : "filter", { props: key === ALL ? {} : { category: key } })
    }

    // One category has nothing to filter between.
    const showBar = sections.length > 1
    const visible = active === ALL ? sections : sections.filter((s) => s.key === active)
    const total = sections.reduce((n, s) => n + s.count, 0)

    const options = [{ key: ALL, label: "All", count: total }, ...sections]

    return (
        <>
            {showBar && (
                // top-16 parks it under the sticky site header (components/nav/site-nav.tsx,
                // h-16 at every width) rather than sliding beneath it; z-40 keeps it
                // over the tiles but below that header's z-50.
                <nav
                    aria-label="Shop by category"
                    className="sticky top-16 z-40 -mx-4 mt-10 border-b border-border bg-background/90 px-4 py-3 backdrop-blur"
                >
                    {/* Scrolls sideways on phones instead of wrapping into a tall block. */}
                    <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
                        {options.map((o) => (
                            <button
                                key={o.key}
                                type="button"
                                onClick={() => choose(o.key)}
                                aria-pressed={active === o.key}
                                className={cn(
                                    "shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-bold uppercase tracking-wide transition-colors",
                                    active === o.key
                                        ? "border-primary bg-primary/15 text-primary"
                                        : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground",
                                )}
                            >
                                {o.label}
                                <span className="ml-1.5 text-xs font-normal opacity-70">{o.count}</span>
                            </button>
                        ))}
                    </div>
                </nav>
            )}

            {visible.map((s) => (
                <div key={s.key}>{s.content}</div>
            ))}
        </>
    )
}
