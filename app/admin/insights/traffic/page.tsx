import { ChartCard, DataTable } from "@/components/admin/insights/chart-card"
import { FigureTile, Panel, RankedBars, Section } from "@/components/admin/insights/kit"
import { formatCurrency, formatNumber } from "@/lib/insights/format"
import { getInsights, parsePeriod, type PeriodParams } from "@/lib/insights"
import { getSearchLog, searchRowsForTraffic } from "@/lib/insights/searches"

const SOURCE_COLUMNS = [
    { key: "source", label: "Source" },
    { key: "medium", label: "Type" },
    { key: "sessions", label: "Visits", format: "number" as const },
    { key: "orders", label: "Orders", format: "number" as const },
    { key: "conversion", label: "Visits that bought", format: "percent" as const },
    { key: "revenue", label: "Revenue", format: "currency" as const },
]

export default async function InsightsTrafficPage({ searchParams }: { searchParams: Promise<PeriodParams> }) {
    const period = parsePeriod(await searchParams)
    const [{ traffic }, searchLog] = await Promise.all([getInsights(period), getSearchLog(period)])
    const bars = (key: "sessions" | "revenue") =>
        traffic.sources.map((s) => ({
            label: String(s.source),
            value: Number(s[key]),
            detail: key === "sessions" ? `${s.orders} orders` : `${s.sessions} visits`,
        }))
    // From the search log once it has data (admins only); until then, what
    // Traffic always showed.
    const searchRows = searchLog ? searchRowsForTraffic(searchLog) : traffic.searches
    const totalSearches = searchLog ? searchLog.total : traffic.totalSearches
    const noResults = searchLog
        ? searchRows.filter((s) => s.status === "Not carried")
        : traffic.searches.filter((s) => Number(s.results) === 0)
    const merchOnly = searchLog ? searchRows.filter((s) => s.status === "Merch only") : []
    const count = (rows: typeof searchRows) => rows.reduce((a, s) => a + Number(s.searches), 0)

    return (
        <div className="space-y-8">
            <div className="grid gap-4 lg:grid-cols-2">
                <ChartCard title="Visits by source" description="Where visitors came from" table={{ columns: SOURCE_COLUMNS, rows: traffic.sources }}>
                    <RankedBars items={bars("sessions")} />
                </ChartCard>
                <ChartCard title="Revenue by source" description="Which sources bring buyers, not just visitors" table={{ columns: SOURCE_COLUMNS, rows: traffic.sources }}>
                    <RankedBars items={bars("revenue")} format={formatCurrency} />
                </ChartCard>
            </div>

            <Section title="All sources" description="Click a column to sort">
                <Panel>
                    <DataTable initialSort="revenue" columns={SOURCE_COLUMNS} rows={traffic.sources} exportName="Traffic sources" />
                </Panel>
            </Section>

            <div className="grid gap-6 lg:grid-cols-2">
                <Section title="Campaigns" description="Links tagged with a campaign name (UTM), e.g. in GoHighLevel emails and Instagram posts">
                    <Panel>
                        <DataTable
                            initialSort="revenue"
                            exportName="Campaigns"
                            columns={[
                                { key: "campaign", label: "Campaign" },
                                { key: "source", label: "Source" },
                                { key: "sessions", label: "Visits", format: "number" },
                                { key: "orders", label: "Orders", format: "number" },
                                { key: "revenue", label: "Revenue", format: "currency" },
                            ]}
                            rows={traffic.campaigns}
                        />
                    </Panel>
                </Section>
                <Section title="First page seen" description="Where visits start, how many leave straight away, and how many buy">
                    <Panel>
                        <DataTable
                            initialSort="sessions"
                            exportName="Landing pages"
                            columns={[
                                { key: "page", label: "Landing page" },
                                { key: "sessions", label: "Visits", format: "number" },
                                { key: "bounceRate", label: "Left at once", format: "percent", hint: "Visits that saw only this page" },
                                { key: "conversion", label: "Bought", format: "percent" },
                            ]}
                            rows={traffic.landingPages}
                        />
                    </Panel>
                </Section>
            </div>

            <Section
                title="Site searches"
                description={
                    searchLog
                        ? "Real numbers: every search typed on Browse, including from visitors who didn't accept tracking (saved with no name). Searches the store has nothing for point to what to stock."
                        : "What people typed into the search box. Searches that found nothing point to books and products the store doesn't carry."
                }
            >
                <div className="grid gap-4 lg:grid-cols-[minmax(0,16rem)_1fr]">
                    <div className="grid content-start gap-4">
                        <FigureTile
                            label="Searches"
                            value={formatNumber(totalSearches)}
                            note={
                                searchLog
                                    ? `${formatNumber(searchLog.withoutTracking)} without tracking${searchLog.hidden ? `; ${formatNumber(searchLog.hidden)} more not saved (looked like personal details)` : ""}`
                                    : period.key === "day" ? "Today so far" : `Over the ${period.label}`
                            }
                        />
                        <FigureTile
                            label={searchLog ? "Not carried" : "Found nothing"}
                            value={formatNumber(count(noResults))}
                            note={
                                noResults.length
                                    ? `${noResults.length} different searches: ${noResults.slice(0, 3).map((s) => `“${s.term}”`).join(", ")}${noResults.length > 3 ? "…" : ""}`
                                    : "None"
                            }
                        />
                        {searchLog && merchOnly.length > 0 && (
                            <FigureTile
                                label="Merch only"
                                value={formatNumber(count(merchOnly))}
                                note="No books matched, but merch did, and it was shown."
                            />
                        )}
                    </div>
                    <Panel>
                        {/* "Clicked a result" is left out for now (Lamont, 2026-12-30). */}
                        {searchLog ? (
                            <DataTable
                                initialSort="searches"
                                exportName="Site searches"
                                maxRows={50}
                                columns={[
                                    { key: "term", label: "Search" },
                                    { key: "searches", label: "Times searched", format: "number" },
                                    { key: "results", label: "Books found", format: "number", hint: "From the latest search without a genre filter. If it was only searched within a genre, that search, and the genre is shown" },
                                    { key: "inGenre", label: "Within genre" },
                                    { key: "status", label: "Do we carry it?", hint: "Found: books shown. Merch only: no books, merch shown. Other genre: not in the chosen genre, but elsewhere in the store. Not carried: nothing in the store matches" },
                                    { key: "lastSearched", label: "Last searched" },
                                ]}
                                rows={searchLog.terms}
                            />
                        ) : (
                            <DataTable
                                initialSort="searches"
                                exportName="Site searches"
                                columns={[
                                    { key: "term", label: "Search" },
                                    { key: "searches", label: "Times searched", format: "number" },
                                    { key: "results", label: "Results found", format: "number" },
                                    { key: "status", label: "Do we carry it?" },
                                ]}
                                rows={traffic.searches}
                            />
                        )}
                    </Panel>
                </div>
            </Section>

            {searchLog && (
                <Section
                    title="Searches by signed-in customers"
                    description={`Only searches by customers who were signed in with Marketing on, so this isn't everyone: ${formatNumber(searchLog.named)} of ${formatNumber(searchLog.total)} searches in this period have a name. The rest are saved without one. Times are to the hour.`}
                >
                    <Panel>
                        {searchLog.byCustomer.length ? (
                            <DataTable
                                exportName="Searches by signed-in customers"
                                maxRows={25}
                                columns={[
                                    { key: "customer", label: "Customer" },
                                    { key: "term", label: "Search" },
                                    { key: "results", label: "Books found", format: "number" },
                                    { key: "status", label: "Do we carry it?" },
                                    { key: "when", label: "When" },
                                ]}
                                rows={searchLog.byCustomer}
                            />
                        ) : (
                            <p className="text-sm text-muted-foreground">No signed-in customer with Marketing on searched in this period.</p>
                        )}
                    </Panel>
                </Section>
            )}
        </div>
    )
}
