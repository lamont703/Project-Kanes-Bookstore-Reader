// supabase/functions/interest-sync/index.ts
//
// Puts interest tags on GoHighLevel contacts and takes them off
// (docs/interest-groups-plan.md, section 3).
//
// Called only by the site's server (Insights → Customers → Update GoHighLevel,
// Delete Browsing History, and turning Marketing off), with the service-role
// key. Anyone else gets 403.
//
// Body: { user_id?: string, dry_run?: boolean }
//   - user_id: one person only; left out, everyone.
//   - dry_run: read GoHighLevel and say what would change, but change nothing.
//
// Switched off unless this function's INTEREST_TAGGING secret is "on". Until
// then only dry runs work. The site has its own switch as well.
//
// Per person: read their tags from GoHighLevel, plan the changes with the same
// rules the site's Preview uses (_shared/interest-diff.ts), make them, then
// update interest_tags and interest_tag_blocks. If GoHighLevel fails for a
// person, nothing is recorded for them and the run carries on.

import { createAdminClient } from '../_shared/supabase-client.ts'
import { addTagsToContact, getContactTags, removeTagsFromContact } from '../_shared/ghl-client.ts'
import {
    planInterestTags,
    planChangesSomething,
    type BlockedTag,
    type DesiredTag,
    type StoredTag,
} from '../_shared/interest-diff.ts'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
/** GoHighLevel allows about 100 requests per 10 seconds; stay well under it. */
const PAUSE_MS = 150

const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function readAll<T>(make: () => any): Promise<T[]> {
    const out: T[] = []
    for (let from = 0; ; from += 1000) {
        const { data, error } = await make().range(from, from + 999)
        if (error) throw new Error(`${error.code ?? ''} ${error.message}`)
        out.push(...(data as T[]))
        if (!data || data.length < 1000) return out
    }
}

Deno.serve(async (req: Request) => {
    if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    const auth = req.headers.get('Authorization') ?? ''
    if (!serviceKey || auth !== `Bearer ${serviceKey}`) return json({ error: 'Forbidden' }, 403)

    let body: { user_id?: unknown; dry_run?: unknown } = {}
    try {
        body = await req.json()
    } catch {
        // An empty body means everyone, for real.
    }
    const userId = typeof body.user_id === 'string' ? body.user_id : null
    if (userId !== null && !UUID_RE.test(userId)) return json({ error: 'Bad user_id' }, 400)
    const dryRun = body.dry_run === true

    if (!dryRun && Deno.env.get('INTEREST_TAGGING') !== 'on') {
        return json({ error: 'Interest tagging is switched off in this function (INTEREST_TAGGING).', switchedOff: true }, 409)
    }

    const db = createAdminClient()

    const { data: desiredData, error: desiredError } = await db.rpc('interest_groups_desired', userId ? { p_user: userId } : {})
    if (desiredError) return json({ error: `Couldn't work out the groups: ${desiredError.message}` }, 500)
    const desired = (desiredData ?? []) as DesiredTag[]

    const storedQuery = () => {
        const q = db.from('interest_tags').select('user_id, tag, reason, qualified_at').order('user_id').order('tag')
        return userId ? q.eq('user_id', userId) : q
    }
    const blocksQuery = () => {
        const q = db.from('interest_tag_blocks').select('user_id, tag').order('user_id').order('tag')
        return userId ? q.eq('user_id', userId) : q
    }
    let stored: StoredTag[]
    let blocks: BlockedTag[]
    try {
        ;[stored, blocks] = await Promise.all([readAll<StoredTag>(storedQuery), readAll<BlockedTag>(blocksQuery)])
    } catch (e) {
        return json({ error: `Couldn't read the site's tag records: ${(e as Error).message}` }, 500)
    }

    const people = [...new Set([...desired.map((d) => d.user_id), ...stored.map((s) => s.user_id)])]
    const contacts = new Map<string, string>()
    for (let i = 0; i < people.length; i += 200) {
        const { data, error } = await db.from('users').select('id, ghl_contact_id').in('id', people.slice(i, i + 200))
        if (error) return json({ error: `Couldn't read contacts: ${error.message}` }, 500)
        for (const u of data ?? []) if (u.ghl_contact_id) contacts.set(u.id, u.ghl_contact_id)
    }

    const result = { dryRun, people: people.length, changed: 0, added: 0, removed: 0, blocked: 0, failed: 0, skippedNoContact: 0 }
    const now = new Date().toISOString()

    for (const person of people) {
        const contactId = contacts.get(person)
        const mine = {
            desired: desired.filter((d) => d.user_id === person),
            stored: stored.filter((s) => s.user_id === person),
            blocks: blocks.filter((b) => b.user_id === person),
        }

        if (!contactId) {
            // No contact to change. Forget any record so it can't go stale.
            result.skippedNoContact++
            if (!dryRun && mine.stored.length) await db.from('interest_tags').delete().eq('user_id', person)
            continue
        }

        try {
            const ghlTags = await getContactTags(contactId)
            await sleep(PAUSE_MS)
            const [plan] = planInterestTags({ ...mine, ghlTags: new Map([[person, ghlTags]]) })
            if (!plan || !planChangesSomething(plan, mine.stored)) continue

            result.changed++
            result.added += plan.add.length
            result.removed += plan.remove.length
            result.blocked += plan.block.length
            if (dryRun) continue

            if (plan.add.length) {
                await addTagsToContact(contactId, plan.add)
                await sleep(PAUSE_MS)
            }
            if (plan.remove.length) {
                await removeTagsFromContact(contactId, plan.remove)
                await sleep(PAUSE_MS)
            }

            if (plan.block.length) {
                const { error } = await db
                    .from('interest_tag_blocks')
                    .upsert(plan.block.map((tag) => ({ user_id: person, tag })), { onConflict: 'user_id,tag', ignoreDuplicates: true })
                if (error) throw new Error(`blocks: ${error.message}`)
            }
            if (plan.forget.length) {
                const { error } = await db.from('interest_tags').delete().eq('user_id', person).in('tag', plan.forget)
                if (error) throw new Error(`forget: ${error.message}`)
            }
            if (plan.record.length) {
                const { error } = await db.from('interest_tags').upsert(
                    plan.record.map((r) => ({ user_id: person, tag: r.tag, reason: r.reason, qualified_at: r.qualified_at, synced_at: now })),
                    { onConflict: 'user_id,tag' },
                )
                if (error) throw new Error(`record: ${error.message}`)
            }
        } catch (e) {
            // Never log contact details; the error text is GoHighLevel's or the database's.
            console.error('[interest-sync] failed for one person:', (e as Error).message.slice(0, 300))
            result.failed++
        }
    }

    return json(result)
})
