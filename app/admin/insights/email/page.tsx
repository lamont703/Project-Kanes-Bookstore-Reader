import { ChartCard, DataTable } from "@/components/admin/insights/chart-card"
import { MultiLineChart } from "@/components/admin/insights/charts"
import { FigureTile, Note, Panel, Section, StatTile } from "@/components/admin/insights/kit"
import { bucketHeading, formatCurrency, formatNumber, formatPercent } from "@/lib/insights/format"
import { getInsights, parsePeriod, type PeriodParams } from "@/lib/insights"
import { EmailSendsSection } from "@/components/admin/insights/interest-sections"

/** Admin-only: GoHighLevel email performance (not in the employees' allowed paths, lib/roles.ts). */
export default async function InsightsEmailPage({ searchParams }: { searchParams: Promise<PeriodParams> }) {
    const period = parsePeriod(await searchParams)
    const { email } = await getInsights(period)
    const openRate = (email.opened.value / Math.max(1, email.sent.value)) * 100
    const clickRate = (email.clicked.value / Math.max(1, email.sent.value)) * 100
    const daily = email.daily.map((d) => ({ date: d.date, Opens: d.opens, Clicks: d.clicks }))

    return (
        <div className="space-y-8">
            <EmailSendsSection period={period} />

            <Note>
                <p>
                    <span className="font-semibold text-foreground">Everything below is sample data.</span> GoHighLevel&apos;s own email
                    reports aren&apos;t connected, so these tiles and charts are made up to show how they could look. The real numbers are
                    in &quot;Emails sent to interest groups&quot; above.
                </p>
            </Note>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatTile label="Emails sent" kpi={email.sent} periodLabel={period.compareLabel} />
                <StatTile label="Opened" kpi={email.opened} periodLabel={period.compareLabel} hint={`${formatPercent(openRate, 1)} of emails sent`} />
                <StatTile label="Clicked" kpi={email.clicked} periodLabel={period.compareLabel} hint={`${formatPercent(clickRate, 1)} of emails sent`} />
                <StatTile label="Unsubscribed" kpi={email.unsubscribed} upIsGood={false} periodLabel={period.compareLabel} />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
                <FigureTile label="Open rate" value={formatPercent(openRate, 1)} note="Opened ÷ sent" />
                <FigureTile label="Click rate" value={formatPercent(clickRate, 1)} note="Clicked ÷ sent" />
                <FigureTile label="Sales from email" value={formatCurrency(email.revenue)} note={`${formatNumber(email.orders)} orders after clicking an email`} />
            </div>

            <ChartCard
                title={`Opens and clicks by ${period.bucketNoun}`}
                table={{
                    columns: [
                        { key: "date", label: bucketHeading(period.bucket), format: "date" },
                        { key: "Opens", label: "Opens", format: "number" },
                        { key: "Clicks", label: "Clicks", format: "number" },
                    ],
                    rows: daily,
                }}
            >
                <MultiLineChart data={daily} series={["Opens", "Clicks"]} />
            </ChartCard>

            <Section title="Campaigns" description="Each GoHighLevel email or automation, click a column to sort">
                <Panel>
                    <DataTable
                        initialSort="revenue"
                        exportName="Email campaigns"
                        columns={[
                            { key: "campaign", label: "Campaign" },
                            { key: "sent", label: "Sent", format: "number" },
                            { key: "openRate", label: "Opened", format: "percent" },
                            { key: "clickRate", label: "Clicked", format: "percent" },
                            { key: "unsubscribes", label: "Unsubscribed", format: "number" },
                            { key: "orders", label: "Orders", format: "number" },
                            { key: "revenue", label: "Sales", format: "currency" },
                        ]}
                        rows={email.campaigns}
                    />
                </Panel>
            </Section>
        </div>
    )
}
