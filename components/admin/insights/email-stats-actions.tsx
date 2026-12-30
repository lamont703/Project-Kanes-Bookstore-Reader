"use client"

/**
 * Insights → Email: "Refresh now" and the Include / Leave out choices for
 * GoHighLevel's emails (docs/email-numbers-plan.md). The server decides what
 * counts; these only send the admin's choice and reload the page.
 */

import * as React from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { formatNumber } from "@/lib/insights/format"

export function RefreshEmailStatsButton({ canEdit, lastFetched }: { canEdit: boolean; lastFetched: string | null }) {
    const router = useRouter()
    const [busy, setBusy] = React.useState(false)

    async function run() {
        setBusy(true)
        try {
            const res = await fetch("/api/admin/email-stats/refresh", { method: "POST" })
            const body = await res.json().catch(() => ({}))
            if (res.ok && body.ok) {
                const parts = [
                    body.newEmails ? `${body.newEmails} new email${body.newEmails === 1 ? "" : "s"}` : null,
                    `numbers updated for ${body.fetched ?? 0}`,
                    body.stillDue ? `${body.stillDue} more on the next refresh` : null,
                ].filter(Boolean)
                const say = `GoHighLevel checked: ${parts.join(", ")}.`
                if (body.message) toast.warning(`${say} Some didn't come through: ${body.message}`)
                else toast.success(say)
                router.refresh()
            } else {
                toast.error(body.message || body.error || "Couldn't reach GoHighLevel. The stored numbers are unchanged.")
            }
        } catch {
            toast.error("Couldn't reach the site. Nothing was changed.")
        } finally {
            setBusy(false)
        }
    }

    return (
        <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" onClick={run} disabled={!canEdit || busy}>
                {busy ? "Refreshing…" : "Refresh now"}
            </Button>
            <span className="text-sm text-muted-foreground">
                {canEdit ? (lastFetched ? `Numbers last fetched ${lastFetched}.` : "No numbers fetched yet.") : "Not available while viewing as someone else."}
            </span>
        </div>
    )
}

export interface ChoiceRow {
    id: number
    subject: string
    sentOn: string
    sent: number
    reason?: string
    override: "" | "include" | "leave-out"
}

/** A list of emails, each with the buttons that change whether it counts. */
export function EmailChoiceList({ rows, mode, canEdit }: { rows: ChoiceRow[]; mode: "counted" | "not-counted"; canEdit: boolean }) {
    const router = useRouter()
    const [busy, setBusy] = React.useState<number | null>(null)

    async function choose(id: number, include: boolean | null) {
        setBusy(id)
        try {
            const res = await fetch(`/api/admin/email-stats/${id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ include }),
            })
            const body = await res.json().catch(() => ({}))
            if (res.ok) {
                toast.success(include === true ? "Now counted." : include === false ? "Left out." : "Back to the automatic rules.")
                router.refresh()
            } else {
                toast.error(body.error || "Couldn't save the choice.")
            }
        } catch {
            toast.error("Couldn't reach the site. Nothing was changed.")
        } finally {
            setBusy(null)
        }
    }

    if (!rows.length) return <p className="text-sm text-muted-foreground">None in this period.</p>

    return (
        <ul className="divide-y divide-border/50">
            {rows.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                        <p className="truncate text-sm text-foreground" title={r.subject}>
                            {r.subject}
                        </p>
                        <p className="text-xs text-muted-foreground">
                            {r.sentOn} · sent to {formatNumber(r.sent)}
                            {r.reason ? ` · ${r.reason}` : ""}
                            {r.override === "include" ? " · counted by an admin" : ""}
                        </p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                        {mode === "not-counted" ? (
                            <Button type="button" size="sm" variant="outline" disabled={!canEdit || busy === r.id} onClick={() => choose(r.id, true)}>
                                Include
                            </Button>
                        ) : (
                            <Button type="button" size="sm" variant="outline" disabled={!canEdit || busy === r.id} onClick={() => choose(r.id, false)}>
                                Leave out
                            </Button>
                        )}
                        {r.override && (
                            <Button type="button" size="sm" variant="ghost" disabled={!canEdit || busy === r.id} onClick={() => choose(r.id, null)}>
                                Use the rules
                            </Button>
                        )}
                    </div>
                </li>
            ))}
        </ul>
    )
}
