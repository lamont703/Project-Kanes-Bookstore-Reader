import { ChartCard, DataTable } from "@/components/admin/insights/chart-card"
import { FigureTile, Panel, RankedBars, Section } from "@/components/admin/insights/kit"
import { formatCurrency, formatNumber } from "@/lib/insights/format"
import { getInsights, parsePeriod, type PeriodParams } from "@/lib/insights"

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
    const { traffic } = await getInsights(period)
    const bars = (key: "sessions" | "revenue") =>
        traffic.sources.map((s) => ({
            label: String(s.source),
            value: Number(s[key]),
            detail: key === "sessions" ? `${s.orders} orders` : `${s.sessions} visits`,
        }))
    const noResults = traffic.searches.filter((s) => Number(s.results) === 0)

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

            <Section title="Site searches" description="What people typed into the search box. Searches that found nothing point to books and products the store doesn't carry.">
                <div className="grid gap-4 lg:grid-cols-[minmax(0,16rem)_1fr]">
                    <div className="grid content-start gap-4">
                        <FigureTile label="Searches" value={formatNumber(traffic.totalSearches)} note={period.key === "day" ? "Today so far" : `Over the ${period.label}`} />
                        <FigureTile
                            label="Found nothing"
                            value={formatNumber(noResults.reduce((a, s) => a + Number(s.searches), 0))}
                            note={`${noResults.length} different searches: ${noResults.slice(0, 3).map((s) => `“${s.term}”`).join(", ")}${noResults.length > 3 ? "…" : ""}`}
                        />
                    </div>
                    <Panel>
                        <DataTable
                            initialSort="searches"
                            exportName="Site searches"
                            columns={[
                                { key: "term", label: "Search" },
                                { key: "searches", label: "Times searched", format: "number" },
                                { key: "results", label: "Results found", format: "number" },
                                { key: "clicked", label: "Clicked a result", format: "percent", hint: "Searches where the visitor opened one of the results" },
                                { key: "status", label: "Do we carry it?" },
                            ]}
                            rows={traffic.searches}
                        />
                    </Panel>
                </div>
            </Section>
        </div>
    )
}
