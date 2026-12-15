import { ChartCard, DataTable } from "@/components/admin/insights/chart-card"
import { TrendChart } from "@/components/admin/insights/charts"
import { FigureTile, FunnelBars, Panel, RankedBars, Section, StatTile } from "@/components/admin/insights/kit"
import { formatCurrency, formatNumber, formatPercent } from "@/lib/insights/format"
import { getInsights, parseRange } from "@/lib/insights"

export default async function InsightsSalesPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
    const range = parseRange((await searchParams).range)
    const { sales } = await getInsights(range)
    const period = `${range} days`
    const funnelRows = sales.funnel.map((s) => ({ step: s.step, count: s.count, share: (s.count / sales.funnel[0].count) * 100 }))
    const dealerShare = (sales.dealerCodes.orders / Math.max(1, sales.orders.value)) * 100

    return (
        <div className="space-y-8">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatTile label="Revenue" kpi={sales.revenue} kind="currency" periodLabel={period} />
                <StatTile label="Orders" kpi={sales.orders} periodLabel={period} />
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
                title="Revenue by day"
                table={{
                    columns: [
                        { key: "date", label: "Day", format: "date" },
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
                <Section title="Dealer codes" description="Orders placed with a KANE-… dealer code">
                    <Panel>
                        <DataTable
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
