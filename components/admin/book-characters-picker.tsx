"use client"

/**
 * Which characters appear in this book (docs/interest-groups-plan.md). KD ticks
 * them here; the site works out each character's crew, and the crews become
 * interest groups for targeted emails.
 *
 * Saved separately from the rest of the book form, straight to
 * public.book_characters. Row-level security lets admins and employees
 * (catalog editors) do this and nobody else.
 */

import * as React from "react"
import { toast } from "sonner"
import { Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { createClient } from "@/lib/supabase/client"
import { BOOK_CHARACTERS } from "@/lib/characters"
import { CREWS, crewOfCharacter } from "@/lib/interest-groups/groups"

export function BookCharactersPicker({ bookId }: { bookId: string }) {
    const [saved, setSaved] = React.useState<Set<string> | null>(null)
    const [chosen, setChosen] = React.useState<Set<string>>(new Set())
    const [saving, setSaving] = React.useState(false)
    const [unavailable, setUnavailable] = React.useState(false)

    React.useEffect(() => {
        let cancelled = false
        createClient()
            .from("book_characters")
            .select("character_slug")
            .eq("book_id", bookId)
            .then(({ data, error }: { data: { character_slug: string }[] | null; error: unknown }) => {
                if (cancelled) return
                if (error) {
                    setUnavailable(true)
                    return
                }
                const slugs = new Set<string>((data ?? []).map((r) => r.character_slug))
                setSaved(slugs)
                setChosen(new Set(slugs))
            })
        return () => {
            cancelled = true
        }
    }, [bookId])

    const toggle = (slug: string) =>
        setChosen((prev) => {
            const next = new Set(prev)
            if (next.has(slug)) next.delete(slug)
            else next.add(slug)
            return next
        })

    const changed = saved !== null && (chosen.size !== saved.size || [...chosen].some((s) => !saved.has(s)))

    async function save() {
        if (!saved) return
        setSaving(true)
        const supabase = createClient()
        const add = [...chosen].filter((s) => !saved.has(s))
        const remove = [...saved].filter((s) => !chosen.has(s))
        try {
            if (add.length) {
                const rows = add.map((slug) => ({ book_id: bookId, character_slug: slug, crew_slug: crewOfCharacter(slug)! }))
                const { error } = await supabase.from("book_characters").insert(rows)
                if (error) throw error
            }
            if (remove.length) {
                const { error } = await supabase.from("book_characters").delete().eq("book_id", bookId).in("character_slug", remove)
                if (error) throw error
            }
            setSaved(new Set(chosen))
            toast.success(chosen.size ? `Saved: ${chosen.size} character${chosen.size === 1 ? "" : "s"} in this book.` : "Saved: no characters in this book.")
        } catch {
            toast.error("Couldn't save the characters. Nothing was changed; try again.")
        } finally {
            setSaving(false)
        }
    }

    return (
        <section className="mt-10 rounded-xl border border-border bg-card p-6">
            <div className="mb-1 flex items-center gap-2">
                <Users className="h-5 w-5 text-secondary" />
                <h2 className="font-display text-2xl tracking-wider">Characters in this book</h2>
            </div>
            <p className="mb-5 text-sm text-muted-foreground">
                Tick everyone who appears. Their crews become interest groups for emails. This saves on its own, separately from the
                form above.
            </p>

            {unavailable ? (
                <p className="text-sm text-muted-foreground">Characters can&apos;t be loaded right now.</p>
            ) : saved === null ? (
                <p className="text-sm text-muted-foreground">Loading…</p>
            ) : (
                <>
                    <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
                        {CREWS.map((crew) => {
                            const people = BOOK_CHARACTERS.filter((c) => c.group === crew.name)
                            if (!people.length) return null
                            return (
                                <fieldset key={crew.slug}>
                                    <legend className="mb-2 text-xs font-bold uppercase tracking-widest text-primary">{crew.name}</legend>
                                    <div className="space-y-1.5">
                                        {people.map((c) => (
                                            <label key={c.slug} className="flex cursor-pointer items-center gap-2 text-sm">
                                                <input
                                                    type="checkbox"
                                                    className="h-4 w-4 accent-primary"
                                                    checked={chosen.has(c.slug)}
                                                    onChange={() => toggle(c.slug)}
                                                />
                                                <span>{c.name}</span>
                                            </label>
                                        ))}
                                    </div>
                                </fieldset>
                            )
                        })}
                    </div>
                    <div className="mt-6 flex items-center gap-3">
                        <Button type="button" onClick={save} disabled={!changed || saving}>
                            {saving ? "Saving…" : "Save characters"}
                        </Button>
                        {changed && <span className="text-sm text-muted-foreground">Unsaved changes</span>}
                    </div>
                </>
            )}
        </section>
    )
}
