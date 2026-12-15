import { ChartCard } from "@/components/admin/insights/chart-card"
import { TrendChart } from "@/components/admin/insights/charts"
import { FigureTile, FunnelBars, Panel, RankedBars, Section, StatTile } from "@/components/admin/insights/kit"
import { formatNumber } from "@/lib/insights/format"
import { getInsights, parseRange } from "@/lib/insights"

export default async function InsightsBookClubPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
    const range = parseRange((await searchParams).range)
    const { bookClub } = await getInsights(range)
    const period = `${range} days`

    return (
        <div className="space-y-8">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
                <StatTile label="Active members" kpi={bookClub.members} periodLabel={period} />
                <StatTile label="New members" kpi={bookClub.joins} periodLabel={period} />
                <StatTile label="Cancellations" kpi={bookClub.cancellations} upIsGood={false} periodLabel={period} />
                <StatTile label="Came back" kpi={bookClub.reactivations} periodLabel={period} hint="Former members who rejoined" />
                <FigureTile label="Failed monthly payments" value={formatNumber(bookClub.failedPayments)} note="Members at risk of lapsing" />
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
                    title="Active members by day"
                    table={{
                        columns: [
                            { key: "date", label: "Day", format: "date" },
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
