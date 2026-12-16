import { ChartCard, DataTable } from "@/components/admin/insights/chart-card"
import { Delta, FigureTile, Note, Panel, RankedBars, Section, StatTile } from "@/components/admin/insights/kit"
import { formatCurrency, formatPercent } from "@/lib/insights/format"
import { getInsights, parsePeriod, type Column, type PeriodParams } from "@/lib/insights"

const LINE_COLUMNS: Column[] = [
    { key: "line", label: "Line" },
    { key: "revenue", label: "Revenue", format: "currency" },
    { key: "cost", label: "Cost", format: "currency" },
    { key: "profit", label: "Profit", format: "currency" },
    { key: "margin", label: "Margin", format: "percent" },
]

const PRODUCT_COLUMNS: Column[] = [
    { key: "product", label: "Product" },
    { key: "type", label: "Type" },
    { key: "category", label: "Genre / category" },
    { key: "sold", label: "Sold", format: "number" },
    { key: "revenue", label: "Revenue", format: "currency" },
    { key: "unitCost", label: "Cost each", format: "currency" },
    { key: "cost", label: "Cost", format: "currency" },
    { key: "profit", label: "Profit", format: "currency" },
    { key: "margin", label: "Margin", format: "percent" },
]

/** Admin-only: profit, costs and margins (not in the employees' allowed paths, lib/roles.ts). */
export default async function InsightsProfitPage({ searchParams }: { searchParams: Promise<PeriodParams> }) {
    const period = parsePeriod(await searchParams)
    const { profit } = await getInsights(period)

    return (
        <div className="space-y-8">
            <Note>
                <p>
                    <span className="font-medium text-foreground">Product costs aren&apos;t stored yet.</span> Profit needs what each book,
                    shirt or candle costs the store (printing, wholesale, shipping in). Once a cost can be entered for each product, these
                    figures come from real costs.
                </p>
            </Note>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatTile label="Revenue" kpi={profit.revenue} kind="currency" periodLabel={period.compareLabel} />
                <StatTile label="Cost of what was sold" kpi={profit.cost} kind="currency" upIsGood={false} periodLabel={period.compareLabel} />
                <StatTile label="Profit" kpi={profit.profit} kind="currency" periodLabel={period.compareLabel} hint="Revenue minus the cost of what was sold. Before overheads." />
                <Panel className="flex flex-col gap-2">
                    <p className="text-sm text-muted-foreground" title="Profit ÷ revenue">
                        Margin
                    </p>
                    <p className="text-3xl font-semibold leading-none tracking-tight text-foreground">{formatPercent(profit.margin.value, 1)}</p>
                    <Delta value={profit.margin.value} previous={profit.margin.previous} periodLabel={period.compareLabel} />
                </Panel>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
                <ChartCard title="Profit by line of business" description="What each line keeps after its costs" table={{ columns: LINE_COLUMNS, rows: profit.byLine }}>
                    <RankedBars
                        items={profit.byLine.map((r) => ({ label: String(r.line), value: Number(r.profit), detail: `${r.margin}% margin` }))}
                        format={formatCurrency}
                    />
                </ChartCard>
                <ChartCard title="Margin by line of business" description="Profit as a share of each line's revenue" table={{ columns: LINE_COLUMNS, rows: profit.byLine }}>
                    <RankedBars
                        items={profit.byLine.map((r) => ({ label: String(r.line), value: Number(r.margin), detail: `${formatCurrency(Number(r.profit))} profit` }))}
                        format={(n) => formatPercent(n, 1)}
                    />
                </ChartCard>
            </div>

            <Section title="Profit by product" description="Click a column to sort. Low margins are worth a look at price or supplier.">
                <Panel>
                    <DataTable initialSort="profit" columns={PRODUCT_COLUMNS} rows={profit.byProduct} exportName="Profit by product" />
                </Panel>
            </Section>

            <div className="grid gap-4 sm:grid-cols-2">
                <FigureTile
                    label="Best margin"
                    value={String([...profit.byProduct].sort((a, b) => Number(b.margin) - Number(a.margin))[0]?.product ?? "—")}
                    note="Among products that sold this period"
                />
                <FigureTile
                    label="Most profit"
                    value={String([...profit.byProduct].sort((a, b) => Number(b.profit) - Number(a.profit))[0]?.product ?? "—")}
                    note="Largest profit in dollars this period"
                />
            </div>
        </div>
    )
}
