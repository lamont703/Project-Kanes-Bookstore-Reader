"use client"

/**
 * Sends a finished Browse search to the search log (app/api/search-log).
 * Mounted by the Browse page only when the log is switched on, and never in
 * the admin draft preview.
 *
 * "Finished" means the text has stayed the same for 1.5 seconds, so "kane"
 * typed letter by letter is one search, not four. The same term with the same
 * genre filter is sent once per 30 minutes per tab. That memory lives in this
 * module only: no cookie, no storage.
 *
 * Only the text and the filter are sent. The server counts the results itself
 * and decides what may be kept.
 */

import * as React from "react"
import { normalizeTerm } from "@/lib/search/catalog-search"

const SETTLE_MS = 1500
const REPEAT_MS = 30 * 60 * 1000
const sent = new Map<string, number>()

export function RecordSearch({ term, genre }: { term: string; genre: string | null }) {
    React.useEffect(() => {
        const normalized = normalizeTerm(term)
        if (normalized.length < 2) return
        const key = `${normalized}\u0000${genre ?? ""}`
        const timer = window.setTimeout(() => {
            const last = sent.get(key)
            if (last && Date.now() - last < REPEAT_MS) return
            sent.set(key, Date.now())
            void fetch("/api/search-log", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ term, genre }),
                credentials: "same-origin",
                keepalive: true,
            }).catch(() => {})
        }, SETTLE_MS)
        return () => window.clearTimeout(timer)
    }, [term, genre])
    return null
}
