import { ChartCard, DataTable } from "@/components/admin/insights/chart-card"
import { Panel, RankedBars, Section } from "@/components/admin/insights/kit"
import { formatCurrency } from "@/lib/insights/format"
import { getInsights, parseRange } from "@/lib/insights"

const SOURCE_COLUMNS = [
    { key: "source", label: "Source" },
    { key: "medium", label: "Type" },
    { key: "sessions", label: "Visits", format: "number" as const },
    { key: "orders", label: "Orders", format: "number" as const },
    { key: "conversion", label: "Visits that bought", format: "percent" as const },
    { key: "revenue", label: "Revenue", format: "currency" as const },
]

export default async function InsightsTrafficPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
    const range = parseRange((await searchParams).range)
    const { traffic } = await getInsights(range)
    const bars = (key: "sessions" | "revenue") =>
        traffic.sources.map((s) => ({
            label: String(s.source),
            value: Number(s[key]),
            detail: key === "sessions" ? `${s.orders} orders` : `${s.sessions} visits`,
        }))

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
                    <DataTable initialSort="revenue" columns={SOURCE_COLUMNS} rows={traffic.sources} />
                </Panel>
            </Section>

            <div className="grid gap-6 lg:grid-cols-2">
                <Section title="Campaigns" description="Links tagged with a campaign name (UTM), e.g. in GoHighLevel emails and Instagram posts">
                    <Panel>
                        <DataTable
                            initialSort="revenue"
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
        </div>
    )
}
