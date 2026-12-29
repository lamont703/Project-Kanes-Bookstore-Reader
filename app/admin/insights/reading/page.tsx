import { ChartCard, DataTable } from "@/components/admin/insights/chart-card"
import { MeterList, Panel, Section, StatTile } from "@/components/admin/insights/kit"
import { getInsights, parsePeriod, type PeriodParams } from "@/lib/insights"

const BOOK_COLUMNS = [
    { key: "book", label: "Book" },
    { key: "readers", label: "Readers", format: "number" as const },
    { key: "opens", label: "Times opened", format: "number" as const },
    { key: "furthest", label: "Avg. furthest page", format: "percent" as const, hint: "How far through the book readers get, on average" },
    { key: "finishRate", label: "Finished", format: "percent" as const },
    { key: "minutesPerReader", label: "Minutes per reader", format: "minutes" as const },
]

export default async function InsightsReadingPage({ searchParams }: { searchParams: Promise<PeriodParams> }) {
    const period = parsePeriod(await searchParams)
    const { reading } = await getInsights(period)

    return (
        <div className="space-y-8">
            <div className="grid gap-4 sm:grid-cols-2">
                <StatTile label="Readers" kpi={reading.readers} periodLabel={period.compareLabel} hint="Members who opened a book in the reader" />
                <StatTile label="Minutes read" kpi={reading.minutesRead} periodLabel={period.compareLabel} />
            </div>

            <ChartCard title="How far readers get" description="Average share of each book read" table={{ columns: BOOK_COLUMNS, rows: reading.books }}>
                <MeterList
                    items={reading.books.map((b) => ({
                        label: String(b.book),
                        value: Number(b.furthest),
                        note: `${b.readers} readers · ${b.finishRate}% finished`,
                    }))}
                />
            </ChartCard>

            <Section title="Every book in the reader">
                <Panel>
                    <DataTable
                            exportName="Every book in the reader" initialSort="readers" columns={BOOK_COLUMNS} rows={reading.books} />
                </Panel>
            </Section>
        </div>
    )
}
