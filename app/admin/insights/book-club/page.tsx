import { ChartCard } from "@/components/admin/insights/chart-card"
import { TrendChart } from "@/components/admin/insights/charts"
import { FigureTile, FunnelBars, Panel, RankedBars, Section, StatTile } from "@/components/admin/insights/kit"
import { bucketHeading, formatCurrency, formatNumber } from "@/lib/insights/format"
import { getInsights, parsePeriod, type PeriodParams } from "@/lib/insights"

export default async function InsightsBookClubPage({ searchParams }: { searchParams: Promise<PeriodParams> }) {
    const period = parsePeriod(await searchParams)
    const { bookClub } = await getInsights(period)

    return (
        <div className="space-y-8">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
                <StatTile label="Active members" kpi={bookClub.members} periodLabel={period.compareLabel} />
                <StatTile label="New members" kpi={bookClub.joins} periodLabel={period.compareLabel} />
                <StatTile label="Cancellations" kpi={bookClub.cancellations} upIsGood={false} periodLabel={period.compareLabel} />
                <StatTile label="Came back" kpi={bookClub.reactivations} periodLabel={period.compareLabel} hint="Former members who rejoined" />
                <FigureTile label="Failed monthly payments" value={formatNumber(bookClub.failedPayments)} note="Members at risk of lapsing" />
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
                <StatTile
                    label="Monthly recurring revenue"
                    kpi={bookClub.mrr}
                    kind="currency"
                    periodLabel={period.compareLabel}
                    hint={`Active members × the ${formatCurrency(bookClub.monthlyFee)} monthly fee. Joining payments are not recurring, so they're left out.`}
                />
                <ChartCard
                    className="lg:col-span-2"
                    title={`Monthly recurring revenue by ${period.bucketNoun}`}
                    description={`What the club would bring in over a month at its size that ${period.bucketNoun}: members × ${formatCurrency(bookClub.monthlyFee)}`}
                    table={{
                        columns: [
                            { key: "date", label: bucketHeading(period.bucket), format: "date" },
                            { key: "mrr", label: "Monthly recurring revenue", format: "currency" },
                        ],
                        rows: bookClub.mrrDaily.map((d) => ({ ...d })),
                    }}
                >
                    <TrendChart data={bookClub.mrrDaily.map((d) => ({ ...d }))} dataKey="mrr" name="Monthly recurring revenue" kind="currency" height={180} />
                </ChartCard>
            </div>

            <ChartCard
                title="Joining the Book Club"
                description="Visits that reached each step of the join form"
                table={{
                    columns: [
                        { key: "step", label: "Step" },
                        { key: "count", label: "Visits", format: "number" },
                    ],
                    rows: bookClub.funnel.map((s) => ({ ...s })),
                }}
            >
                <FunnelBars steps={bookClub.funnel} />
            </ChartCard>

            <div className="grid gap-4 lg:grid-cols-3">
                <ChartCard
                    className="lg:col-span-2"
                    title={`Active members by ${period.bucketNoun}`}
                    table={{
                        columns: [
                            { key: "date", label: bucketHeading(period.bucket), format: "date" },
                            { key: "members", label: "Members", format: "number" },
                        ],
                        rows: bookClub.membersDaily.map((d) => ({ ...d })),
                    }}
                >
                    <TrendChart data={bookClub.membersDaily.map((d) => ({ ...d }))} dataKey="members" name="Members" />
                </ChartCard>
                <Section title="Why members left">
                    <Panel>
                        <RankedBars items={bookClub.cancelReasons.map((r) => ({ label: String(r.reason), value: Number(r.members) }))} />
                    </Panel>
                </Section>
            </div>
        </div>
    )
}
