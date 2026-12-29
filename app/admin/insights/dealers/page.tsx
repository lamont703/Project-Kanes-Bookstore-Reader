import { ChartCard, DataTable } from "@/components/admin/insights/chart-card"
import { FigureTile, Note, Panel, RankedBars, Section } from "@/components/admin/insights/kit"
import { formatCurrency, formatNumber } from "@/lib/insights/format"
import { getInsights, parsePeriod, type Column, type PeriodParams } from "@/lib/insights"

/** Admin-only: dealer sales and commissions (not in the employees' allowed paths, lib/roles.ts). */
export default async function InsightsDealersPage({ searchParams }: { searchParams: Promise<PeriodParams> }) {
    const period = parsePeriod(await searchParams)
    const { dealers } = await getInsights(period)
    const columns: Column[] = [
        { key: "dealer", label: "Dealer" },
        { key: "code", label: "Code" },
        { key: "visits", label: "Visits from their link", format: "number", hint: "Visits that arrived with the dealer's code or referral link" },
        { key: "orders", label: "Orders", format: "number" },
        { key: "conversion", label: "Visits that bought", format: "percent" },
        { key: "sales", label: "Sales after discount", format: "currency" },
        { key: "discount", label: "Discount given", format: "currency" },
        { key: "newCustomers", label: "New customers", format: "number" },
        { key: "commission", label: `Commission (${dealers.commissionRate}%, placeholder)`, format: "currency" },
    ]

    return (
        <div className="space-y-8">
            <Note>
                <p>
                    <span className="font-medium text-foreground">Commission rate to be confirmed.</span> Commissions are worked out at a
                    placeholder {dealers.commissionRate}% of sales after the 35% dealer discount. Once KD sets the real rate (and whether it
                    applies before or after the discount), these figures follow it.
                </p>
            </Note>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <FigureTile label="Dealer orders" value={formatNumber(dealers.orders)} note={`${formatNumber(dealers.newCustomers)} from first-time customers`} />
                <FigureTile label="Dealer sales" value={formatCurrency(dealers.sales)} note="After the 35% discount" />
                <FigureTile label="Discount given" value={formatCurrency(dealers.discount)} />
                <FigureTile label="Commission owed" value={formatCurrency(dealers.commission)} note={`At the ${dealers.commissionRate}% placeholder rate`} />
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
                <ChartCard title="Sales by dealer" table={{ columns, rows: dealers.dealers }}>
                    <RankedBars
                        items={dealers.dealers.map((d) => ({ label: String(d.dealer), value: Number(d.sales), detail: `${d.orders} orders` }))}
                        format={formatCurrency}
                    />
                </ChartCard>
                <ChartCard title="New customers by dealer" description="Referral performance: first-time buyers each dealer brought in" table={{ columns, rows: dealers.dealers }}>
                    <RankedBars items={dealers.dealers.map((d) => ({ label: String(d.dealer), value: Number(d.newCustomers), detail: `${d.visits} visits` }))} />
                </ChartCard>
            </div>

            <Section title="Every dealer" description="Click a column to sort">
                <Panel>
                    <DataTable initialSort="sales" columns={columns} rows={dealers.dealers} exportName="Dealers" />
                </Panel>
            </Section>
        </div>
    )
}
