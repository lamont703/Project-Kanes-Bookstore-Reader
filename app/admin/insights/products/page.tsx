import { ChartCard, DataTable } from "@/components/admin/insights/chart-card"
import { Panel, RankedBars, Section } from "@/components/admin/insights/kit"
import { formatCurrency } from "@/lib/insights/format"
import { getInsights, parseRange } from "@/lib/insights"

const PRODUCT_COLUMNS = [
    { key: "product", label: "Product" },
    { key: "type", label: "Type" },
    { key: "category", label: "Genre / category" },
    { key: "views", label: "Views", format: "number" as const },
    { key: "addToCart", label: "Added to cart", format: "number" as const },
    { key: "purchases", label: "Bought", format: "number" as const },
    { key: "conversion", label: "Views that bought", format: "percent" as const },
    { key: "revenue", label: "Revenue", format: "currency" as const },
]

export default async function InsightsProductsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
    const range = parseRange((await searchParams).range)
    const { products } = await getInsights(range)

    // "Looked at, not bought": among the more-viewed half, the weakest converters.
    const byViews = [...products.products].sort((a, b) => Number(b.views) - Number(a.views))
    const popular = byViews.slice(0, Math.ceil(byViews.length / 2))
    const browsedNotBought = [...popular].sort((a, b) => Number(a.conversion) - Number(b.conversion)).slice(0, 3)
    const noResults = products.searches.filter((s) => Number(s.results) === 0)

    return (
        <div className="space-y-8">
            <Section title="Every book and product" description="Click a column to sort. Revenue comes from paid orders only.">
                <Panel>
                    <DataTable initialSort="revenue" columns={PRODUCT_COLUMNS} rows={products.products} />
                </Panel>
            </Section>

            <div className="grid gap-4 lg:grid-cols-2">
                <ChartCard title="Revenue by product" table={{ columns: PRODUCT_COLUMNS, rows: products.products }}>
                    <RankedBars
                        items={products.products.map((p) => ({ label: String(p.product), value: Number(p.revenue), detail: `${p.purchases} sold` }))}
                        format={formatCurrency}
                    />
                </ChartCard>
                <Panel className="space-y-4">
                    <div>
                        <h3 className="text-sm font-semibold text-foreground">Looked at a lot, rarely bought</h3>
                        <p className="text-xs text-muted-foreground">Popular pages that don&apos;t turn into sales. Worth checking the price, photos or description.</p>
                    </div>
                    <ul className="space-y-3">
                        {browsedNotBought.map((p) => (
                            <li key={String(p.product)} className="flex items-baseline justify-between gap-3 border-b border-border/50 pb-2 text-sm last:border-0">
                                <span className="text-foreground">{p.product}</span>
                                <span className="text-right text-xs text-muted-foreground">
                                    {Number(p.views).toLocaleString()} views · {p.purchases} bought ({p.conversion}%)
                                </span>
                            </li>
                        ))}
                    </ul>
                </Panel>
            </div>

            <Section title="What people searched for" description={noResults.length ? `${noResults.length} search${noResults.length > 1 ? "es" : ""} found nothing: a sign of demand the store isn't meeting.` : undefined}>
                <Panel>
                    <DataTable
                        initialSort="searches"
                        columns={[
                            { key: "term", label: "Search" },
                            { key: "searches", label: "Times searched", format: "number" },
                            { key: "results", label: "Results found", format: "number" },
                        ]}
                        rows={products.searches}
                    />
                </Panel>
            </Section>
        </div>
    )
}
