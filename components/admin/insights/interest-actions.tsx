"use client"

/**
 * The buttons and forms for interest groups in Insights: Update GoHighLevel,
 * Lift block, and the email send log. The server decides whether tagging is
 * switched on; these only show what it says.
 */

import * as React from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function UpdateGhlButton({ canTag, reason }: { canTag: boolean; reason: string }) {
    const router = useRouter()
    const [busy, setBusy] = React.useState(false)

    async function run() {
        setBusy(true)
        try {
            const res = await fetch("/api/admin/interest-groups/sync", { method: "POST" })
            const body = await res.json().catch(() => ({}))
            if (res.ok && body.ok) {
                toast.success(
                    `GoHighLevel updated: ${body.added ?? 0} tag${body.added === 1 ? "" : "s"} added, ${body.removed ?? 0} removed` +
                        (body.blocked ? `, ${body.blocked} removed by hand and now left off` : "") +
                        (body.failed ? `. ${body.failed} ${body.failed === 1 ? "person" : "people"} couldn't be updated; try again.` : "."),
                )
                router.refresh()
            } else {
                toast.error(body.message || body.error || "Couldn't update GoHighLevel.")
            }
        } catch {
            toast.error("Couldn't reach the site. Nothing was changed.")
        } finally {
            setBusy(false)
        }
    }

    return (
        <div className="flex flex-wrap items-center gap-3">
            <Button type="button" onClick={run} disabled={!canTag || busy}>
                {busy ? "Updating…" : "Update GoHighLevel"}
            </Button>
            {!canTag && <span className="text-sm text-muted-foreground">{reason}</span>}
        </div>
    )
}

export function LiftBlockButton({ userId, tag }: { userId: string; tag: string }) {
    const router = useRouter()
    const [busy, setBusy] = React.useState(false)
    async function lift() {
        setBusy(true)
        try {
            const res = await fetch("/api/admin/interest-groups/blocks", {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ userId, tag }),
            })
            if (res.ok) {
                toast.success("Block lifted. The tag goes back on at the next update.")
                router.refresh()
            } else toast.error("Couldn't lift the block.")
        } finally {
            setBusy(false)
        }
    }
    return (
        <Button type="button" size="sm" variant="outline" onClick={lift} disabled={busy}>
            Lift block
        </Button>
    )
}

export function LogSendForm({ groups }: { groups: { tag: string; label: string }[] }) {
    const router = useRouter()
    const [busy, setBusy] = React.useState(false)
    const today = new Date().toISOString().slice(0, 10)

    async function submit(e: React.FormEvent<HTMLFormElement>) {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        setBusy(true)
        try {
            const res = await fetch("/api/admin/interest-groups/email-sends", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    tag: form.get("tag"),
                    campaign: form.get("campaign"),
                    // Noon in the store's day, so the date never slips a day either way.
                    sentAt: `${form.get("sentAt")}T12:00:00-05:00`,
                    recipients: form.get("recipients") || null,
                    note: form.get("note") || "",
                }),
            })
            const body = await res.json().catch(() => ({}))
            if (res.ok) {
                toast.success("Send logged.")
                ;(e.target as HTMLFormElement).reset()
                router.refresh()
            } else toast.error(body.error || "Couldn't log the send.")
        } finally {
            setBusy(false)
        }
    }

    return (
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1.5 lg:col-span-1">
                <Label htmlFor="send-tag">Group</Label>
                <select id="send-tag" name="tag" required className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm">
                    <option value="">Choose…</option>
                    {groups.map((g) => (
                        <option key={g.tag} value={g.tag}>
                            {g.label}
                        </option>
                    ))}
                </select>
            </div>
            <div className="space-y-1.5">
                <Label htmlFor="send-campaign">Campaign name (as in the links)</Label>
                <Input id="send-campaign" name="campaign" required placeholder="sports-20270115" pattern="[a-z0-9-]{1,100}" />
            </div>
            <div className="space-y-1.5">
                <Label htmlFor="send-date">Date sent</Label>
                <Input id="send-date" name="sentAt" type="date" required defaultValue={today} />
            </div>
            <div className="space-y-1.5">
                <Label htmlFor="send-recipients">Recipients</Label>
                <Input id="send-recipients" name="recipients" type="number" min={0} step={1} />
            </div>
            <div className="space-y-1.5">
                <Label htmlFor="send-note">Note</Label>
                <Input id="send-note" name="note" maxLength={500} />
            </div>
            <div className="sm:col-span-2 lg:col-span-5">
                <Button type="submit" disabled={busy}>
                    {busy ? "Saving…" : "Log this send"}
                </Button>
            </div>
        </form>
    )
}

export function SendNumbersForm({ id, opened, clicked }: { id: number; opened: number | null; clicked: number | null }) {
    const router = useRouter()
    const [busy, setBusy] = React.useState(false)
    async function submit(e: React.FormEvent<HTMLFormElement>) {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        setBusy(true)
        try {
            const res = await fetch("/api/admin/interest-groups/email-sends", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id, opened: form.get("opened") ?? null, clicked: form.get("clicked") ?? null }),
            })
            if (res.ok) {
                toast.success("Saved.")
                router.refresh()
            } else toast.error("Couldn't save the numbers.")
        } finally {
            setBusy(false)
        }
    }
    return (
        <form onSubmit={submit} className="flex items-center gap-2">
            <Input aria-label="Opened" name="opened" type="number" min={0} step={1} defaultValue={opened ?? ""} placeholder="Opened" className="h-8 w-24" />
            <Input aria-label="Clicked" name="clicked" type="number" min={0} step={1} defaultValue={clicked ?? ""} placeholder="Clicked" className="h-8 w-24" />
            <Button type="submit" size="sm" variant="outline" disabled={busy}>
                Save
            </Button>
        </form>
    )
}
