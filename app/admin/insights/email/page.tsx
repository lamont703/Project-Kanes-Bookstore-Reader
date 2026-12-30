import { after } from "next/server"
import { ChartCard, DataTable } from "@/components/admin/insights/chart-card"
import { MultiLineChart } from "@/components/admin/insights/charts"
import { FigureTile, Note, Panel, RankedBars, Section, StatTile } from "@/components/admin/insights/kit"
import { bucketHeading, formatCurrency, formatNumber, formatPercent } from "@/lib/insights/format"
import { getInsights, parsePeriod, type Period, type PeriodParams } from "@/lib/insights"
import { EmailSendsSection } from "@/components/admin/insights/interest-sections"
import { EmailChoiceList, RefreshEmailStatsButton, type ChoiceRow } from "@/components/admin/insights/email-stats-actions"
import { getEmailStats, type EmailStatsReport } from "@/lib/insights/email-stats"
import { storeWhen } from "@/lib/email-stats/report"
import { autoRefreshEmailStats } from "@/lib/email-stats/server"
import { getViewerContext } from "@/lib/view-as/server"
import type { Row } from "@/lib/insights/types"

/**
 * Admin-only: GoHighLevel email performance (not in the employees' allowed
 * paths, lib/roles.ts). The numbers come from ghl_email_stats, kept up to
 * date from GoHighLevel (docs/email-numbers-plan.md): opening this page
 * refreshes them in the background, and "Refresh now" does it straight away.
 * Until the first refresh has stored something, the old sample tiles show.
 */
export default async function InsightsEmailPage({ searchParams }: { searchParams: Promise<PeriodParams> }) {
    const period = parsePeriod(await searchParams)
    const [stats, viewer] = await Promise.all([getEmailStats(period), getViewerContext()])
    const canEdit = !viewer.viewingAs

    // Refresh after the page has been sent, so it never waits on GoHighLevel.
    if (stats && canEdit) after(() => autoRefreshEmailStats())

    return (
        <div className="space-y-8">
            <EmailSendsSection period={period} />
            {stats?.hasAny ? <LiveEmail stats={stats} period={period} canEdit={canEdit} /> : <SampleEmail period={period} stats={stats} canEdit={canEdit} />}
        </div>
    )
}

const choiceRow = (r: Row): ChoiceRow => ({
    id: Number(r.id),
    subject: String(r.subject ?? ""),
    sentOn: String(r.sentOn ?? ""),
    sent: Number(r.sent ?? 0),
    reason: r.reason ? String(r.reason) : undefined,
    override: (r.override as ChoiceRow["override"]) ?? "",
})

function LiveEmail({ stats, period, canEdit }: { stats: EmailStatsReport; period: Period; canEdit: boolean }) {
    const lastFetched = stats.lastFetched ? storeWhen(stats.lastFetched) : null
    const bars = stats.emails.map((e) => ({
        label: `${String(e.sentOn ?? "").slice(5)} · ${e.subject}`,
        value: Number(e.opened),
        detail: `${formatPercent(Number(e.openRate), 1)} of ${formatNumber(Number(e.delivered))} delivered`,
    }))

    return (
        <>
            <Section
                title="GoHighLevel emails (real numbers)"
                description="Kane's marketing emails completed in this period, with GoHighLevel's own totals. Order follow-ups and sends to fewer than 10 people are left out; see “Not counted” below."
            >
                <RefreshEmailStatsButton canEdit={canEdit} lastFetched={lastFetched} />
            </Section>

            <Note>
                <p>
                    Opens run high: Apple Mail and some other mail apps open emails automatically.
                    {stats.clicksAllZero && (
                        <>
                            {" "}
                            <span className="font-semibold text-foreground">Clicks aren&apos;t coming through yet (being checked):</span> every
                            email shows 0 clicks, so the click numbers can&apos;t be trusted for now.
                        </>
                    )}
                    {stats.waiting > 0 &&
                        ` ${stats.waiting} email${stats.waiting === 1 ? " is" : "s are"} still waiting for numbers and will appear after the next refresh.`}
                </p>
            </Note>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatTile label="Emails sent" kpi={stats.sent} periodLabel={period.compareLabel} />
                <StatTile label="Opened" kpi={stats.opened} periodLabel={period.compareLabel} hint={`${formatPercent(stats.openRate, 1)} of emails delivered`} />
                <StatTile label="Clicked" kpi={stats.clicked} periodLabel={period.compareLabel} hint={`${formatPercent(stats.clickRate, 1)} of emails delivered`} />
                <StatTile label="Unsubscribed" kpi={stats.unsubscribed} upIsGood={false} periodLabel={period.compareLabel} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
                <FigureTile label="Open rate" value={formatPercent(stats.openRate, 1)} note="Opened ÷ delivered" />
                <FigureTile label="Click rate" value={formatPercent(stats.clickRate, 1)} note={stats.clicksAllZero ? "Clicked ÷ delivered (being checked)" : "Clicked ÷ delivered"} />
            </div>

            <p className="text-sm text-muted-foreground">
                {formatNumber(stats.delivered)} delivered · {formatNumber(stats.hardBounced)} hard and {formatNumber(stats.softBounced)} soft bounces ·{" "}
                {formatNumber(stats.complained)} spam complaints · {formatNumber(stats.replied)} replies. Sales after an email are in “Emails sent to
                interest groups” above, for sends logged there; GoHighLevel doesn&apos;t report sales.
            </p>

            {bars.length > 0 && (
                <ChartCard
                    title="Opens by email"
                    description="GoHighLevel gives totals per email, not per day."
                    table={{
                        columns: [
                            { key: "sentOn", label: "Sent on", format: "date" },
                            { key: "subject", label: "Subject" },
                            { key: "opened", label: "Opened", format: "number" },
                        ],
                        rows: stats.emails,
                    }}
                >
                    <RankedBars items={bars} />
                </ChartCard>
            )}

            <Section title="Emails" description="Each marketing email completed in this period, click a column to sort">
                <Panel>
                    {stats.emails.length ? (
                        <DataTable
                            initialSort="sentOn"
                            exportName="GoHighLevel emails"
                            maxRows={25}
                            columns={[
                                { key: "subject", label: "Subject" },
                                { key: "sentOn", label: "Sent on", format: "date" },
                                { key: "sent", label: "Sent", format: "number" },
                                { key: "delivered", label: "Delivered", format: "number" },
                                { key: "opened", label: "Opened", format: "number" },
                                { key: "openRate", label: "Open rate", format: "percent", hint: "Opened ÷ delivered" },
                                { key: "clicked", label: "Clicked", format: "number" },
                                { key: "unsubscribed", label: "Unsubscribed", format: "number" },
                                { key: "bounced", label: "Bounced", format: "number" },
                                { key: "complaints", label: "Complaints", format: "number" },
                                { key: "numbersAsOf", label: "Numbers as of" },
                            ]}
                            rows={stats.emails}
                        />
                    ) : (
                        <p className="text-sm text-muted-foreground">No marketing emails were completed in this period.</p>
                    )}
                </Panel>
            </Section>

            {stats.campaignsListed === 0 && <p className="text-sm text-muted-foreground">No email campaigns yet: everything above is a Smart List bulk email.</p>}

            <Panel>
                <details>
                    <summary className="cursor-pointer text-sm font-medium text-foreground">
                        Not counted ({formatNumber(stats.notCounted.length)}): order follow-ups, small sends and emails left out by hand
                    </summary>
                    <div className="mt-3">
                        <EmailChoiceList rows={stats.notCounted.map(choiceRow)} mode="not-counted" canEdit={canEdit} />
                    </div>
                </details>
            </Panel>

            <Panel>
                <details>
                    <summary className="cursor-pointer text-sm font-medium text-foreground">Leave an email out</summary>
                    <div className="mt-3">
                        <EmailChoiceList rows={stats.emails.map(choiceRow)} mode="counted" canEdit={canEdit} />
                    </div>
                </details>
            </Panel>
        </>
    )
}

/** Before the first refresh: the old sample tiles, clearly marked. */
async function SampleEmail({ period, stats, canEdit }: { period: Period; stats: EmailStatsReport | null; canEdit: boolean }) {
    const { email } = await getInsights(period)
    const openRate = (email.opened.value / Math.max(1, email.sent.value)) * 100
    const clickRate = (email.clicked.value / Math.max(1, email.sent.value)) * 100
    const daily = email.daily.map((d) => ({ date: d.date, Opens: d.opens, Clicks: d.clicks }))

    return (
        <>
            {stats && (
                <Section title="GoHighLevel emails" description="GoHighLevel's numbers haven't been fetched yet. They're fetched when this page opens; reload in a minute, or refresh now.">
                    <RefreshEmailStatsButton canEdit={canEdit} lastFetched={null} />
                </Section>
            )}

            <Note>
                <p>
                    <span className="font-semibold text-foreground">Everything below is sample data.</span> GoHighLevel&apos;s numbers aren&apos;t here
                    yet, so these tiles and charts are made up to show how they could look. The real numbers are in &quot;Emails sent to interest
                    groups&quot; above.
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
        </>
    )
}
