import { ChartCard, DataTable } from "@/components/admin/insights/chart-card"
import { FigureTile, Note, Panel, RankedBars, Section } from "@/components/admin/insights/kit"
import { formatCurrency, formatNumber } from "@/lib/insights/format"
import { getInsights, parsePeriod, type Column, type PeriodParams } from "@/lib/insights"

const COLUMNS: Column[] = [
    { key: "item", label: "Item" },
    { key: "type", label: "Type" },
    { key: "category", label: "Category" },
    { key: "onHand", label: "On hand", format: "number" },
    { key: "price", label: "Price", format: "currency" },
    { key: "value", label: "Value", format: "currency", hint: "On hand × price" },
    { key: "sold", label: "Sold this period", format: "number" },
    { key: "daysOfStock", label: "Days of stock left", format: "number", hint: "At this period's selling pace. Blank when nothing sold." },
    { key: "status", label: "Status" },
]

/**
 * Physical stock: paperbacks and More Funk merchandise. Employees may open
 * this report (lib/roles.ts) — KD wants catalog staff to see inventory.
 */
export default async function InsightsInventoryPage({ searchParams }: { searchParams: Promise<PeriodParams> }) {
    const period = parsePeriod(await searchParams)
    const { inventory } = await getInsights(period)
    const slow = inventory.items.filter((r) => r.status === "Slow-moving")
    const low = inventory.items.filter((r) => r.status === "Low stock")

    return (
        <div className="space-y-8">
            <Note>
                <p>
                    Counts are the stock levels set on each paperback and merchandise item. E-books and Komet cards aren&apos;t stocked, so
                    they&apos;re not here. Value is at the selling price until product costs are stored, then it can be shown at cost too.
                </p>
            </Note>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <FigureTile label="Units on hand" value={formatNumber(inventory.unitsOnHand)} note={`Across ${inventory.items.length} items`} />
                <FigureTile label="Inventory value" value={formatCurrency(inventory.retailValue)} note="At selling price" />
                <FigureTile label="Low stock" value={formatNumber(inventory.lowStock)} note={low.length ? low.map((r) => r.item).join(", ") : "Nothing under 8 units"} />
                <FigureTile label="Slow-moving" value={formatNumber(inventory.slowMoving)} note="Selling under 2 a month at this period's pace" />
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
                <ChartCard title="Value on the shelf" description="Where the money tied up in stock sits" table={{ columns: COLUMNS, rows: inventory.items }}>
                    <RankedBars
                        items={inventory.items.map((r) => ({ label: String(r.item), value: Number(r.value), detail: `${r.onHand} on hand` }))}
                        format={formatCurrency}
                    />
                </ChartCard>
                <Section title="Slow-moving merchandise" description="Stock that isn't selling. Candidates for a promotion, a bundle or no reorder.">
                    <Panel>
                        <DataTable
                            exportName="Slow-moving merchandise"
                            initialSort="value"
                            columns={[
                                { key: "item", label: "Item" },
                                { key: "onHand", label: "On hand", format: "number" },
                                { key: "value", label: "Value", format: "currency" },
                                { key: "sold", label: "Sold this period", format: "number" },
                            ]}
                            rows={slow}
                        />
                    </Panel>
                </Section>
            </div>

            <Section title="Every stocked item" description="Click a column to sort">
                <Panel>
                    <DataTable initialSort="value" columns={COLUMNS} rows={inventory.items} exportName="Inventory" />
                </Panel>
            </Section>
        </div>
    )
}
