import { ChartCard, DataTable } from "@/components/admin/insights/chart-card"
import { TrendChart } from "@/components/admin/insights/charts"
import { FigureTile, FunnelBars, Panel, RankedBars, Section, SegmentedBar, StatTile } from "@/components/admin/insights/kit"
import { bucketHeading, formatCurrency, formatNumber, formatPercent } from "@/lib/insights/format"
import { getInsights, parsePeriod, type PeriodParams } from "@/lib/insights"

export default async function InsightsSalesPage({ searchParams }: { searchParams: Promise<PeriodParams> }) {
    const period = parsePeriod(await searchParams)
    const { sales } = await getInsights(period)
    const funnelRows = sales.funnel.map((s) => ({ step: s.step, count: s.count, share: (s.count / sales.funnel[0].count) * 100 }))
    const dealerShare = (sales.dealerCodes.orders / Math.max(1, sales.orders.value)) * 100
    const [firstTime, returning] = sales.customerMix

    return (
        <div className="space-y-8">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatTile label="Revenue" kpi={sales.revenue} kind="currency" periodLabel={period.compareLabel} />
                <StatTile label="Orders" kpi={sales.orders} periodLabel={period.compareLabel} />
                <FigureTile
                    label="Abandoned carts"
                    value={formatNumber(sales.abandonedCarts.count)}
                    note={`${formatCurrency(sales.abandonedCarts.value)} left in carts that never checked out`}
                />
                <FigureTile
                    label="Orders with a dealer code"
                    value={formatPercent(dealerShare, 0)}
                    note={`${formatNumber(sales.dealerCodes.newCustomers)} of ${formatNumber(sales.dealerCodes.orders)} were first-time buyers · ${formatCurrency(sales.dealerCodes.discount)} discounted`}
                />
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
                <ChartCard
                    title="Revenue by line of business"
                    description="Physical books, e-books, More Funk merchandise and Book Club memberships"
                    table={{
                        columns: [
                            { key: "line", label: "Line" },
                            { key: "revenue", label: "Revenue", format: "currency" },
                            { key: "share", label: "Share", format: "percent" },
                            { key: "orders", label: "Orders", format: "number" },
                        ],
                        rows: sales.revenueByLine,
                    }}
                >
                    <RankedBars
                        items={sales.revenueByLine.map((r) => ({ label: String(r.line), value: Number(r.revenue), detail: `${r.share}% of revenue` }))}
                        format={formatCurrency}
                    />
                </ChartCard>
                <ChartCard
                    title="First-time vs returning customers"
                    description="Customers who bought in this period, split by whether they had bought before"
                    table={{
                        columns: [
                            { key: "group", label: "Customers" },
                            { key: "customers", label: "People", format: "number" },
                            { key: "orders", label: "Orders", format: "number" },
                            { key: "revenue", label: "Revenue", format: "currency" },
                            { key: "averageOrder", label: "Average order", format: "currency" },
                        ],
                        rows: sales.customerMix,
                    }}
                >
                    <div className="space-y-5">
                        <div className="space-y-2">
                            <p className="text-xs text-muted-foreground">Share of revenue</p>
                            <SegmentedBar
                                parts={sales.customerMix.map((r) => ({ label: String(r.group), value: Number(r.revenue) }))}
                            />
                        </div>
                        <dl className="grid grid-cols-2 gap-4 text-sm">
                            {[firstTime, returning].map((r) => (
                                <div key={String(r.group)} className="space-y-0.5">
                                    <dt className="text-muted-foreground">{r.group}</dt>
                                    <dd className="text-lg font-semibold text-foreground">{formatCurrency(Number(r.revenue))}</dd>
                                    <dd className="text-xs text-muted-foreground">
                                        {formatNumber(Number(r.customers))} people · {formatNumber(Number(r.orders))} orders · {formatCurrency(Number(r.averageOrder))} average
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    </div>
                </ChartCard>
            </div>

            <ChartCard
                title="From looking to buying"
                description="Visits that reached each step. The biggest drop is where to focus."
                table={{
                    columns: [
                        { key: "step", label: "Step" },
                        { key: "count", label: "Visits", format: "number" },
                        { key: "share", label: "Of step 1", format: "percent" },
                    ],
                    rows: funnelRows,
                }}
            >
                <FunnelBars steps={sales.funnel} />
            </ChartCard>

            <ChartCard
                title={`Revenue by ${period.bucketNoun}`}
                table={{
                    columns: [
                        { key: "date", label: bucketHeading(period.bucket), format: "date" },
                        { key: "orders", label: "Orders", format: "number" },
                        { key: "revenue", label: "Revenue", format: "currency" },
                    ],
                    rows: sales.daily.map((d) => ({ ...d })),
                }}
            >
                <TrendChart data={sales.daily.map((d) => ({ ...d }))} dataKey="revenue" name="Revenue" kind="currency" />
            </ChartCard>

            <div className="grid gap-6 lg:grid-cols-2">
                <Section title="Why payments failed" description="Card problems at checkout. Card details are never recorded.">
                    <Panel>
                        <RankedBars items={sales.paymentErrors.map((e) => ({ label: String(e.error), value: Number(e.count) }))} />
                    </Panel>
                </Section>
                <Section title="Dealer codes" description="Orders placed with a KANE-… dealer code. Each dealer is on the Dealers report.">
                    <Panel>
                        <DataTable
                            exportName="Dealer codes"
                            columns={[
                                { key: "measure", label: "Measure" },
                                { key: "value", label: "Value" },
                            ]}
                            rows={[
                                { measure: "Orders", value: formatNumber(sales.dealerCodes.orders) },
                                { measure: "Revenue after discount", value: formatCurrency(sales.dealerCodes.revenue) },
                                { measure: "Total discount given", value: formatCurrency(sales.dealerCodes.discount) },
                                { measure: "First-time buyers", value: formatNumber(sales.dealerCodes.newCustomers) },
                            ]}
                        />
                    </Panel>
                </Section>
            </div>
        </div>
    )
}
