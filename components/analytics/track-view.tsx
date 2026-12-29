"use client"

/**
 * Small client hooks for server-rendered pages: a book or product page records
 * which item was looked at; the browse page records what was searched for and
 * how many results it found. Each renders nothing and is a no-op without consent.
 */

import * as React from "react"
import { track } from "@/lib/analytics/track"

export function TrackItemView({ bookId }: { bookId: string }) {
    React.useEffect(() => {
        track("item_view", { bookId })
    }, [bookId])
    return null
}

export function TrackSearch({ term, results }: { term: string; results: number }) {
    React.useEffect(() => {
        const t = term.trim().toLowerCase().slice(0, 100)
        if (t) track("search", { props: { term: t, results } })
    }, [term, results])
    return null
}
