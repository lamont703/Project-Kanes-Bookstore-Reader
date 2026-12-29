import { ChartCard, DataTable } from "@/components/admin/insights/chart-card"
import { TrendChart } from "@/components/admin/insights/charts"
import { Delta, FigureTile, Panel, SegmentedBar, Section, StatTile } from "@/components/admin/insights/kit"
import { bucketHeading, formatCurrency, formatPercent } from "@/lib/insights/format"
import { getInsights, parsePeriod, type PeriodParams } from "@/lib/insights"

export default async function InsightsOverviewPage({ searchParams }: { searchParams: Promise<PeriodParams> }) {
    const period = parsePeriod(await searchParams)
    const { overview } = await getInsights(period)
    const { kpis } = overview
    const daily = overview.daily.map((d) => ({ ...d }))
    const returningShare = (overview.newVsReturning.returning / (overview.newVsReturning.returning + overview.newVsReturning.newVisitors)) * 100

    return (
        <div className="space-y-8">
            {/* The one number this page leads with. */}
            <Panel className="grid gap-6 lg:grid-cols-[minmax(0,18rem)_1fr]">
                <div className="flex flex-col justify-center gap-2">
                    <p className="text-sm text-muted-foreground">Revenue, {period.label}</p>
                    <p className="text-5xl font-semibold tracking-tight text-foreground sm:text-6xl">{formatCurrency(kpis.revenue.value)}</p>
                    <Delta value={kpis.revenue.value} previous={kpis.revenue.previous} periodLabel={period.compareLabel} />
                </div>
                <TrendChart data={daily} dataKey="revenue" name="Revenue" kind="currency" height={180} />
            </Panel>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
                <StatTile label="Visitors" kpi={kpis.visitors} periodLabel={period.compareLabel} hint="Different people (browsers) who visited" />
                <StatTile label="Visits" kpi={kpis.sessions} periodLabel={period.compareLabel} hint="A visit ends after 30 minutes with no activity" />
                <StatTile label="Orders" kpi={kpis.orders} periodLabel={period.compareLabel} />
                <StatTile label="Visits that bought" kpi={kpis.conversionRate} kind="percent" periodLabel={period.compareLabel} hint="Conversion rate: orders ÷ visits" />
                <StatTile label="Average order" kpi={kpis.averageOrderValue} kind="currency" periodLabel={period.compareLabel} />
            </div>

            <ChartCard
                title={`Visitors by ${period.bucketNoun}`}
                table={{
                    columns: [
                        { key: "date", label: bucketHeading(period.bucket), format: "date" },
                        { key: "visitors", label: "Visitors", format: "number" },
                        { key: "sessions", label: "Visits", format: "number" },
                        { key: "orders", label: "Orders", format: "number" },
                        { key: "revenue", label: "Revenue", format: "currency" },
                    ],
                    rows: daily,
                }}
            >
                <TrendChart data={daily} dataKey="visitors" name="Visitors" />
            </ChartCard>

            <div className="grid gap-4 lg:grid-cols-3">
                <Panel className="space-y-4 lg:col-span-2">
                    <h3 className="text-sm font-semibold text-foreground">Devices</h3>
                    <SegmentedBar parts={overview.devices} />
                </Panel>
                <FigureTile
                    label="Returning visitors"
                    value={formatPercent(returningShare, 0)}
                    note="Share of visitors who had been here before"
                />
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
                <Section title="Most visited pages" description="Views, and the average time people spent on the page">
                    <Panel>
                        <DataTable
                            exportName="Most visited pages"
                            initialSort="views"
                            columns={[
                                { key: "page", label: "Page" },
                                { key: "views", label: "Views", format: "number" },
                                { key: "avgTime", label: "Avg. time", format: "minutes" },
                            ]}
                            rows={overview.topPages}
                        />
                    </Panel>
                </Section>
                <Section title="Where visitors are" description="Top cities by visits">
                    <Panel>
                        <DataTable
                            exportName="Visitors by city"
                            initialSort="sessions"
                            columns={[
                                { key: "city", label: "City" },
                                { key: "sessions", label: "Visits", format: "number" },
                                { key: "orders", label: "Orders", format: "number" },
                            ]}
                            rows={overview.topCities}
                        />
                    </Panel>
                </Section>
            </div>
        </div>
    )
}
