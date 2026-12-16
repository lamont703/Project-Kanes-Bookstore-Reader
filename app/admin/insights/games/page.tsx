import { ChartCard, DataTable } from "@/components/admin/insights/chart-card"
import { MultiLineChart } from "@/components/admin/insights/charts"
import { FigureTile, Panel, Section, StatTile } from "@/components/admin/insights/kit"
import { bucketHeading, formatPercent } from "@/lib/insights/format"
import { getInsights, parsePeriod, type PeriodParams } from "@/lib/insights"

export default async function InsightsGamesPage({ searchParams }: { searchParams: Promise<PeriodParams> }) {
    const period = parsePeriod(await searchParams)
    const { games } = await getInsights(period)

    return (
        <div className="space-y-8">
            <div className="grid gap-4 sm:grid-cols-3">
                <StatTile label="Games played" kpi={games.plays} periodLabel={period.compareLabel} />
                <StatTile label="Players" kpi={games.players} periodLabel={period.compareLabel} />
                <FigureTile
                    label="Players who then shopped"
                    value={formatPercent(games.wentOnToShop, 0)}
                    note="Viewed a book or product in the same visit after playing"
                />
            </div>

            <ChartCard
                title={`Games played by ${period.bucketNoun}`}
                table={{
                    columns: [{ key: "date", label: bucketHeading(period.bucket), format: "date" }, ...games.gameNames.map((g) => ({ key: g, label: g, format: "number" as const }))],
                    rows: games.daily,
                }}
            >
                <MultiLineChart data={games.daily} series={games.gameNames} />
            </ChartCard>

            <Section title="Each game">
                <Panel>
                    <DataTable
                            exportName="Each game"
                        initialSort="plays"
                        columns={[
                            { key: "game", label: "Game" },
                            { key: "plays", label: "Plays", format: "number" },
                            { key: "players", label: "Players", format: "number" },
                            { key: "avgMinutes", label: "Avg. game", format: "minutes" },
                            { key: "wentOnToShop", label: "Then shopped", format: "percent" },
                            { key: "highlights", label: "Highlights" },
                        ]}
                        rows={games.games}
                    />
                </Panel>
            </Section>
        </div>
    )
}
