import { ChartCard, DataTable } from "@/components/admin/insights/chart-card"
import { MultiLineChart } from "@/components/admin/insights/charts"
import { FigureTile, Panel, Section, StatTile } from "@/components/admin/insights/kit"
import { formatPercent } from "@/lib/insights/format"
import { getInsights, parseRange } from "@/lib/insights"

export default async function InsightsGamesPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
    const range = parseRange((await searchParams).range)
    const { games } = await getInsights(range)
    const period = `${range} days`

    return (
        <div className="space-y-8">
            <div className="grid gap-4 sm:grid-cols-3">
                <StatTile label="Games played" kpi={games.plays} periodLabel={period} />
                <StatTile label="Players" kpi={games.players} periodLabel={period} />
                <FigureTile
                    label="Players who then shopped"
                    value={formatPercent(games.wentOnToShop, 0)}
                    note="Viewed a book or product in the same visit after playing"
                />
            </div>

            <ChartCard
                title="Games played by day"
                table={{
                    columns: [{ key: "date", label: "Day", format: "date" }, ...games.gameNames.map((g) => ({ key: g, label: g, format: "number" as const }))],
                    rows: games.daily,
                }}
            >
                <MultiLineChart data={games.daily} series={games.gameNames} />
            </ChartCard>

            <Section title="Each game">
                <Panel>
                    <DataTable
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
