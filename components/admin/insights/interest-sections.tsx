/**
 * Interest groups and the measurements that go with them, as Insights sections
 * (docs/interest-groups-plan.md, sections 4 and 5). Server components; the
 * pages render them for admins only.
 */

import { DataTable } from "@/components/admin/insights/chart-card"
import { FigureTile, Note, Panel, Section } from "@/components/admin/insights/kit"
import { LiftBlockButton, LogSendForm, SendNumbersForm, UpdateGhlButton } from "@/components/admin/insights/interest-actions"
import { formatNumber } from "@/lib/insights/format"
import type { Period } from "@/lib/insights/types"
import {
    getEmailSends,
    getGroupSpend,
    getInterestOverview,
    getLookVsSell,
    getReturning,
    type TaggingStatus,
} from "@/lib/interest-groups/server"

const dateFmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" })
const when = (iso: string) => dateFmt.format(new Date(iso))

function statusReason(s: TaggingStatus): string {
    if (!s.switchOn && !s.wordingLive) return "Switched off: tagging isn't turned on yet, and the Privacy Policy doesn't have the interest-groups section yet."
    if (!s.switchOn) return "Switched off: tagging isn't turned on yet."
    if (!s.wordingLive) return "Switched off until the Privacy Policy has the interest-groups section."
    return ""
}

/** Insights → Customers: the groups, the preview of the next update, and blocks. */
export async function InterestGroupsSection() {
    const o = await getInterestOverview()
    if (o.unavailable) {
        return (
            <Section title="Interest groups">
                <Note>
                    <p>Interest groups can&apos;t be read right now, so nothing is shown.</p>
                </Note>
            </Section>
        )
    }

    const off = !o.status.canTag
    return (
        <Section
            title="Interest groups"
            description="Who is in each genre and crew group for targeted emails. Joining: buying a book in the group, or viewing two different books in it within 90 days (signed in, with Marketing on)."
        >
            {off && (
                <Note>
                    <p>
                        <span className="font-semibold text-foreground">Not switched on yet.</span> Nobody has been tagged in GoHighLevel. The
                        groups and the preview below come from the site&apos;s own data only. Tagging starts once the interest-sync function is
                        deployed, the Privacy Policy has the interest-groups section and tagging is turned on.
                    </p>
                </Note>
            )}

            <div className="grid gap-4 sm:grid-cols-3">
                <FigureTile label="People in at least one group" value={formatNumber(o.people)} />
                <FigureTile label="Next update would add" value={`${formatNumber(o.preview.add)} tags`} note={`for ${formatNumber(o.preview.people)} people, from the site's records`} />
                <FigureTile label="Next update would remove" value={`${formatNumber(o.preview.remove)} tags`} note={o.lastSynced ? `Last update ${when(o.lastSynced)}` : "Never updated"} />
            </div>

            <Panel>
                <DataTable
                    exportName="Interest groups"
                    initialSort="members"
                    columns={[
                        { key: "group", label: "Group" },
                        { key: "kind", label: "Kind" },
                        { key: "tag", label: "GoHighLevel tag" },
                        { key: "members", label: "Members", format: "number" },
                        { key: "byPurchase", label: "By purchase", format: "number" },
                        { key: "byBrowsing", label: "By browsing", format: "number" },
                        { key: "tagged", label: "Tagged now", format: "number" },
                        { key: "toAdd", label: "Would add", format: "number", hint: "Preview of the next update. Tags someone removed by hand in GoHighLevel are found during the update and left off." },
                        { key: "toRemove", label: "Would remove", format: "number" },
                    ]}
                    rows={o.groups.map((g) => ({ ...g }))}
                />
            </Panel>

            <UpdateGhlButton canTag={o.status.canTag} reason={statusReason(o.status)} />

            {o.blocks.length > 0 && (
                <Panel>
                    <h3 className="mb-2 text-sm font-semibold">Removed by hand in GoHighLevel</h3>
                    <p className="mb-3 text-sm text-muted-foreground">The site leaves these tags off. Lift a block to let the site put the tag back.</p>
                    <ul className="divide-y divide-border">
                        {o.blocks.map((b) => (
                            <li key={`${b.userId}-${b.tag}`} className="flex items-center justify-between gap-3 py-2 text-sm">
                                <span>
                                    {b.customer} · {b.group} · since {when(b.since)}
                                </span>
                                <LiftBlockButton userId={b.userId} tag={b.tag} />
                            </li>
                        ))}
                    </ul>
                </Panel>
            )}
        </Section>
    )
}

/** Insights → Customers: what each group spends in the period. */
export async function GroupSpendSection({ period }: { period: Period }) {
    const rows = await getGroupSpend(period)
    if (!rows) return null
    return (
        <Section
            title="What each group spends"
            description={`Orders from each group's members, ${period.label}. People can be in several groups, so don't add the groups together.`}
        >
            <Panel>
                {rows.length ? (
                    <DataTable
                        exportName="Group spend"
                        initialSort="spend"
                        columns={[
                            { key: "group", label: "Group" },
                            { key: "kind", label: "Kind" },
                            { key: "members", label: "Members", format: "number" },
                            { key: "buyers", label: "Bought this period", format: "number" },
                            { key: "orders", label: "Orders", format: "number" },
                            { key: "spend", label: "Spent", format: "currency" },
                            { key: "spendPerMember", label: "Spent per member", format: "currency" },
                            { key: "ordersPerMember", label: "Orders per member", format: "number" },
                        ]}
                        rows={rows.map((r) => ({ ...r, ordersPerMember: r.ordersPerMember === null ? null : Math.round(r.ordersPerMember * 100) / 100 }))}
                    />
                ) : (
                    <p className="text-sm text-muted-foreground">No group has members yet.</p>
                )}
            </Panel>
        </Section>
    )
}

/** Insights → Customers: first-time, repeat and gone quiet. */
export async function ReturningSection() {
    const r = await getReturning()
    if (!r) return null
    return (
        <Section
            title="Who comes back"
            description="Customers who have ordered, as of today. Gone quiet: bought before, but no order and no signed-in visit in the last 90 days."
        >
            <div className="grid gap-4 sm:grid-cols-3">
                <FigureTile label="First-time" value={formatNumber(r.firstTime)} note="One order so far" />
                <FigureTile label="Repeat" value={formatNumber(r.repeat)} note="Two or more orders" />
                <FigureTile label="Gone quiet" value={formatNumber(r.goneQuiet)} note={r.usedVisits ? "No order or linked visit in 90 days" : "No order in 90 days (visits unavailable)"} />
            </div>
            <Panel>
                <DataTable
                    exportName="New and returning buyers"
                    columns={[
                        { key: "month", label: "Month", format: "date" },
                        { key: "newBuyers", label: "First-time buyers", format: "number" },
                        { key: "returningBuyers", label: "Returning buyers", format: "number" },
                    ]}
                    rows={r.months.map((m) => ({ ...m }))}
                />
            </Panel>
        </Section>
    )
}

/** Insights → Products: views against sales, by genre group and by crew. */
export async function LookVsSellSection({ period, withTracking }: { period: Period; withTracking: boolean }) {
    const data = await getLookVsSell(period, { withTracking })
    if (!data) return null
    const columns = [
        { key: "group", label: "Group" },
        { key: "views", label: "Views", format: "number" as const },
        { key: "addToCart", label: "Added to cart", format: "number" as const },
        { key: "unitsSold", label: "Sold", format: "number" as const },
        { key: "soldPerView", label: "Sold per 100 views", format: "number" as const },
        { key: "revenue", label: "Revenue", format: "currency" as const },
    ]
    const round = (rows: typeof data.genres) => rows.map((r) => ({ ...r, soldPerView: r.soldPerView === null ? null : Math.round(r.soldPerView * 10) / 10 }))
    return (
        <Section
            title="What people look at against what sells"
            description={`By genre group and by crew, ${period.label}. ${withTracking ? "Views and add-to-carts come from Analytics-consented browsing; sales come from orders." : "Views need the tracker, so they show as —."}`}
        >
            <div className="grid gap-4 xl:grid-cols-2">
                <Panel>
                    <h3 className="mb-2 text-sm font-semibold">By genre group</h3>
                    <DataTable exportName="Look vs sell by genre" initialSort="unitsSold" columns={columns} rows={round(data.genres)} />
                </Panel>
                <Panel>
                    <h3 className="mb-2 text-sm font-semibold">By crew</h3>
                    <p className="mb-2 text-xs text-muted-foreground">Counts only books whose characters have been marked in the book form.</p>
                    <DataTable exportName="Look vs sell by crew" columns={columns} rows={round(data.crews)} />
                </Panel>
            </div>
        </Section>
    )
}

/** Insights → Email: emails sent to interest groups, and what followed. */
export async function EmailSendsSection({ period }: { period: Period }) {
    const data = await getEmailSends(period)
    if (!data) return null
    return (
        <Section
            title="Emails sent to interest groups (real numbers)"
            description="Each send is logged here by hand after it goes out from GoHighLevel. Orders compare the group's 14 days after the send with the 14 days before."
        >
            <Panel>
                {data.sends.length ? (
                    <div className="space-y-4">
                        <DataTable
                            exportName="Email sends"
                            columns={[
                                { key: "sentAt", label: "Sent", format: "date" },
                                { key: "group", label: "Group" },
                                { key: "campaign", label: "Campaign" },
                                { key: "recipients", label: "Recipients", format: "number" },
                                { key: "opened", label: "Opened", format: "number" },
                                { key: "clicked", label: "Clicked", format: "number" },
                                { key: "ordersBefore", label: "Orders 14 days before", format: "number" },
                                { key: "ordersAfter", label: "Orders 14 days after", format: "number" },
                                { key: "salesAfter", label: "Sales 14 days after", format: "currency" },
                                { key: "visits", label: "Visits from the email", format: "number", hint: "Only visitors with Analytics on are counted." },
                                { key: "ordersFromVisits", label: "Orders within 7 days of a visit", format: "number", hint: "Only visitors signed in with Marketing on can be tied to an order." },
                            ]}
                            rows={data.sends.map(({ id: _id, tag: _tag, note: _note, ...r }) => ({ ...r }))}
                        />
                        <div className="space-y-2">
                            <h3 className="text-sm font-semibold">Type in GoHighLevel&apos;s opens and clicks</h3>
                            {data.sends.map((s) => (
                                <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 text-sm">
                                    <span>
                                        {when(s.sentAt)} · {s.campaign}
                                    </span>
                                    <SendNumbersForm id={s.id} opened={s.opened} clicked={s.clicked} />
                                </div>
                            ))}
                        </div>
                    </div>
                ) : (
                    <p className="text-sm text-muted-foreground">No sends logged {period.label}.</p>
                )}
            </Panel>
            <Panel>
                <h3 className="mb-3 text-sm font-semibold">Log a send</h3>
                <LogSendForm groups={data.groups} />
            </Panel>
        </Section>
    )
}
