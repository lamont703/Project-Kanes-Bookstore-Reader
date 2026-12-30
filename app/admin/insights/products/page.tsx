import { ChartCard, DataTable } from "@/components/admin/insights/chart-card"
import { Panel, RankedBars, Section } from "@/components/admin/insights/kit"
import { getEffectiveRole } from "@/lib/current-role"
import { formatCurrency, formatNumber } from "@/lib/insights/format"
import { getInsights, parsePeriod, type Column, type PeriodParams } from "@/lib/insights"
import { isAdminRole } from "@/lib/roles"
import { liveSectionsForViewer } from "@/lib/insights"
import { LookVsSellSection } from "@/components/admin/insights/interest-sections"
import { getSearchLog } from "@/lib/insights/searches"

const PRODUCT_COLUMNS: Column[] = [
    { key: "product", label: "Product" },
    { key: "type", label: "Type" },
    { key: "category", label: "Genre / category" },
    { key: "views", label: "Views", format: "number" },
    { key: "addToCart", label: "Added to cart", format: "number" },
    { key: "purchases", label: "Bought", format: "number" },
    { key: "conversion", label: "Views that bought", format: "percent" },
    { key: "revenue", label: "Revenue", format: "currency" },
]

/**
 * Product performance. One of the two reports employees may open (with
 * Inventory), so for them it leaves out revenue: KD keeps revenue, profit and
 * commissions to admins. They still see views, carts, sales in units and
 * conversion, which is what catalog work needs.
 */
export default async function InsightsProductsPage({ searchParams }: { searchParams: Promise<PeriodParams> }) {
    const period = parsePeriod(await searchParams)
    // The search log is admins only (getSearchLog returns null for anyone else),
    // so employees keep the sample list until KD decides (plan, question 6).
    const [{ products, traffic }, role, live, searchLog] = await Promise.all([getInsights(period), getEffectiveRole(), liveSectionsForViewer(), getSearchLog(period)])
    const showRevenue = isAdminRole(role)
    const columns = showRevenue ? PRODUCT_COLUMNS : PRODUCT_COLUMNS.filter((c) => c.key !== "revenue")
    const rows = showRevenue ? products.products : products.products.map(({ revenue: _revenue, ...rest }) => rest)

    // "Looked at, not bought": among the more-viewed half, the weakest converters.
    const byViews = [...products.products].sort((a, b) => Number(b.views) - Number(a.views))
    const popular = byViews.slice(0, Math.ceil(byViews.length / 2))
    const browsedNotBought = [...popular].sort((a, b) => Number(a.conversion) - Number(b.conversion)).slice(0, 3)
    // Every term the store has nothing for, not just the most searched.
    const notCarried = searchLog
        ? searchLog.terms.filter((t) => t.status === "Not carried")
        : traffic.searches.filter((s) => s.results !== null && Number(s.results) === 0)

    return (
        <div className="space-y-8">
            <Section
                title="Every book and product"
                description={showRevenue ? "Click a column to sort. Revenue comes from paid orders only." : "Click a column to sort. Sales are counted in units."}
            >
                <Panel>
                    <DataTable initialSort={showRevenue ? "revenue" : "purchases"} columns={columns} rows={rows} exportName="Products" />
                </Panel>
            </Section>

            <div className="grid gap-4 lg:grid-cols-2">
                {showRevenue ? (
                    <ChartCard title="Revenue by product" table={{ columns, rows }}>
                        <RankedBars
                            items={products.products.map((p) => ({ label: String(p.product), value: Number(p.revenue), detail: `${p.purchases} sold` }))}
                            format={formatCurrency}
                        />
                    </ChartCard>
                ) : (
                    <ChartCard title="Units sold by product" table={{ columns, rows }}>
                        <RankedBars
                            items={products.products.map((p) => ({ label: String(p.product), value: Number(p.purchases), detail: `${formatNumber(Number(p.views))} views` }))}
                        />
                    </ChartCard>
                )}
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

            <Section
                title="Searched for, but we don't carry it"
                description="Site searches that found nothing. Ideas for what to stock next. Every search is on the Traffic report."
            >
                <Panel>
                    <DataTable
                        initialSort="searches"
                        exportName="Searches with no results"
                        columns={[
                            { key: "term", label: "Search" },
                            { key: "searches", label: "Times searched", format: "number" },
                            ...(searchLog ? [{ key: "lastSearched", label: "Last searched" }] : []),
                        ]}
                        rows={notCarried}
                    />
                </Panel>
            </Section>

            {/* Admins only: it uses tracked browsing and revenue. */}
            {showRevenue && <LookVsSellSection period={period} withTracking={live.includes("products")} />}
        </div>
    )
}
