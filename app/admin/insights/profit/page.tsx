import { redirect } from "next/navigation"

/**
 * The Profit report was removed (KD, 2026-12-30: track sales only, no profit,
 * loss or product costs). Old links and bookmarks go to Sales, keeping the
 * chosen period.
 */
export default async function InsightsProfitRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(await searchParams)) {
        for (const v of Array.isArray(value) ? value : value === undefined ? [] : [value]) params.append(key, v)
    }
    const query = params.toString()
    redirect(`/admin/insights/sales${query ? `?${query}` : ""}`)
}
