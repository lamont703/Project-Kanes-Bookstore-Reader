import { ChartCard, DataTable } from "@/components/admin/insights/chart-card"
import { Panel, RankedBars, Section } from "@/components/admin/insights/kit"
import { formatPercent } from "@/lib/insights/format"
import { getInsights, parsePeriod, type PeriodParams } from "@/lib/insights"
import { getEffectiveRole } from "@/lib/current-role"
import { GroupSpendSection, InterestGroupsSection, ReturningSection } from "@/components/admin/insights/interest-sections"

export default async function InsightsCustomersPage({ searchParams }: { searchParams: Promise<PeriodParams> }) {
    const period = parsePeriod(await searchParams)
    const [{ customers }, role] = await Promise.all([getInsights(period), getEffectiveRole()])
    // Interest groups hold customers' groups and spending: admins only.
    const isAdmin = role === "admin"

    return (
        <div className="space-y-8">
            {isAdmin && <InterestGroupsSection />}
            {isAdmin && <ReturningSection />}
            {isAdmin && <GroupSpendSection period={period} />}

            <div className="grid gap-4 lg:grid-cols-2">
                <ChartCard
                    title="What customers are interested in"
                    description="Share of browsing and buying by genre or product category"
                    table={{
                        columns: [
                            { key: "label", label: "Interest" },
                            { key: "value", label: "Share", format: "percent" },
                        ],
                        rows: customers.interests.map((i) => ({ ...i })),
                    }}
                >
                    <RankedBars items={customers.interests} format={(n) => formatPercent(n, 0)} />
                </ChartCard>

                <Section title="Customer groups" description="Groups built from what people browse and buy. Each can become a GoHighLevel tag for targeted emails.">
                    <Panel>
                        <DataTable
                            exportName="Customer groups"
                            initialSort="customers"
                            columns={[
                                { key: "segment", label: "Group" },
                                { key: "rule", label: "Who's in it" },
                                { key: "customers", label: "Customers", format: "number" },
                            ]}
                            rows={customers.segments}
                        />
                    </Panel>
                </Section>
            </div>

            <Section title="Customers" description="Each signed-in customer's interests, activity and spend">
                <Panel>
                    <DataTable
                            exportName="Customers"
                        initialSort="spend"
                        maxRows={10}
                        columns={[
                            { key: "customer", label: "Customer" },
                            { key: "interests", label: "Interests", format: "tags" },
                            { key: "segment", label: "Main group" },
                            { key: "lastVisit", label: "Last visit", format: "date" },
                            { key: "visits", label: "Visits", format: "number" },
                            { key: "orders", label: "Orders", format: "number" },
                            { key: "spend", label: "Spent", format: "currency" },
                        ]}
                        rows={customers.customers}
                    />
                </Panel>
            </Section>
        </div>
    )
}
