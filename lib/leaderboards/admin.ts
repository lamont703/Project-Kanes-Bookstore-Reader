/**
 * Moderating the arcade: what /admin/games reads and changes. Runs as the
 * signed-in admin; row security (is_admin) is what allows it.
 */

import { createClient } from "@/lib/supabase/client"
import type { GameSlug } from "./types"

/** Most rows a list shows. Older ones are reached by searching. */
export const ADMIN_LIST_LIMIT = 100

export interface AdminScore {
    id: number
    user_id: string
    game: GameSlug
    score: number
    seconds: number
    moves: number | null
    level: number | null
    draw_count: 1 | 3 | null
    hidden: boolean
    created_at: string
    arcade_players: { username: string }
}

export interface AdminPlayer {
    user_id: string
    username: string
    created_at: string
    users: { email: string } | null
    game_scores: { count: number }[]
}

export interface BlockedName {
    word: string
    whole_name: boolean
}

export type ScoreOrder = "newest" | "best"

/** "_" is legal in a username but means "any character" to ILIKE. */
const contains = (text: string) => `%${text.trim().replace(/[\\%_]/g, "\\$&")}%`

/** An update or delete that row security filtered out succeeds with no rows. */
function changed(result: { error: { message: string; code?: string } | null; data: unknown[] | null }) {
    if (result.error) throw result.error
    if (!result.data?.length) throw new Error("Nothing changed. Reload the page and check you are signed in as an admin.")
}

export async function listScores(filter: { game: GameSlug | "all"; search: string; order: ScoreOrder; hiddenOnly: boolean }) {
    let query = createClient()
        .from("game_scores")
        .select("id,user_id,game,score,seconds,moves,level,draw_count,hidden,created_at,arcade_players!inner(username)")
    if (filter.game !== "all") query = query.eq("game", filter.game)
    if (filter.hiddenOnly) query = query.eq("hidden", true)
    if (filter.search.trim()) query = query.ilike("arcade_players.username", contains(filter.search))
    // Best only makes sense within a game: Solitaire ranks by time.
    if (filter.order === "best" && filter.game === "solitaire") query = query.order("seconds").order("moves")
    else if (filter.order === "best" && filter.game !== "all") query = query.order("score", { ascending: false })
    const { data, error } = await query.order("created_at", { ascending: false }).limit(ADMIN_LIST_LIMIT)
    if (error) throw error
    return (data ?? []) as unknown as AdminScore[]
}

export async function setScoreHidden(id: number, hidden: boolean) {
    changed(await createClient().from("game_scores").update({ hidden }).eq("id", id).select("id"))
}

export async function listPlayers(search: string) {
    let query = createClient().from("arcade_players").select("user_id,username,created_at,users(email),game_scores(count)")
    if (search.trim()) query = query.ilike("username", contains(search))
    const { data, error } = await query.order("created_at", { ascending: false }).limit(ADMIN_LIST_LIMIT)
    if (error) throw error
    return (data ?? []) as unknown as AdminPlayer[]
}

/** Returns what went wrong in plain words, or null when it saved. */
export async function renamePlayer(userId: string, username: string): Promise<string | null> {
    const result = await createClient().from("arcade_players").update({ username }).eq("user_id", userId).select("user_id")
    if (result.error?.code === "23505") return "Another player has that username."
    if (result.error?.code === "23514") return "That username is on the blocked list or isn't valid."
    changed(result)
    return null
}

/** Takes the username and, with it, every score the player has posted. */
export async function removePlayer(userId: string) {
    changed(await createClient().from("arcade_players").delete().eq("user_id", userId).select("user_id"))
}

export async function listBlockedNames() {
    const { data, error } = await createClient().from("arcade_blocked_names").select("word,whole_name").order("word")
    if (error) throw error
    return (data ?? []) as BlockedName[]
}

/** The form the database compares in: see arcade_plain_name() in the migration. */
export const plainName = (text: string) =>
    text
        .toLowerCase()
        .replace(/[013457]/g, (d) => ({ "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t" })[d]!)
        .replace(/[^a-z]/g, "")

export async function addBlockedName(name: BlockedName): Promise<string | null> {
    const { error } = await createClient().from("arcade_blocked_names").insert(name)
    if (error?.code === "23505") return "That word is already on the list."
    if (error) throw error
    return null
}

export async function removeBlockedName(word: string) {
    changed(await createClient().from("arcade_blocked_names").delete().eq("word", word).select("word"))
}
