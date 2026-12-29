import { Button } from "@/components/ui/button"
import Link from "next/link"
import { SiteHeader } from "@/components/site-header"
import DiscussionThreadClient from "../discussion-thread-client"
import { getViewerContext } from "@/lib/view-as/server"
import { redirect } from "next/navigation"

export default async function DiscussionThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  // `userId` is the member being viewed during a View As session, `user` stays
  // the real signed-in account — a post or a vote cast from inside a view is
  // still the admin's, so DiscussionThreadClient blocks both. See
  // lib/view-as/server.ts.
  const { realUser: user, userId, db: supabase } = await getViewerContext()

  // Auth check
  if (!user || !userId) redirect(`/login?redirect=/book-club/discussions/${id}`)

  // Fetch the topic
  const { data: topic, error: topicError } = await supabase
    .from("discussion_topics")
    .select("*, books(title, cover_image_url)")
    .eq("id", id)
    .is("deleted_at", null)
    .single()

  if (topicError || !topic) {
    return (
      <div className="min-h-screen">
        <SiteHeader />
        <div className="container mx-auto px-4 py-8 text-center">
          <h1 className="text-3xl font-bold mb-4">Discussion not found</h1>
          <p className="text-muted-foreground mb-6">This room may have been removed or you may not have access.</p>
          <Link href="/book-club/discussions">
            <Button>Back to Discussions</Button>
          </Link>
        </div>
      </div>
    )
  }

  // Fetch top-level posts (flat fetch — client will display nested via parent_id)
  const { data: posts } = await supabase
    .from("discussion_posts")
    .select(`
      id,
      topic_id,
      parent_id,
      author_id,
      content,
      likes,
      created_at,
      updated_at
    `)
    .eq("topic_id", id)
    .is("deleted_at", null)
    .order("created_at", { ascending: true })

  // Fetch current user's votes for this topic's posts
  const postIds = (posts ?? []).map((p: any) => p.id)
  let userVotes: Record<string, "up" | "down"> = {}
  if (postIds.length > 0) {
    const { data: votes } = await supabase
      .from("discussion_votes")
      .select("post_id, vote_type")
      .eq("user_id", userId)
      .in("post_id", postIds)

    for (const v of votes ?? []) {
      userVotes[v.post_id] = v.vote_type as "up" | "down"
    }
  }

  // Authors show by their arcade username, never their account name (which is
  // a real name, and can be an email address). discussion_author_names() reads
  // the usernames, since arcade_players is private
  // (supabase/migrations/20261230000001_discussion_author_names.sql). Until it
  // exists, or for an author with no username, the client shows "Komet Explorer".
  const authorIds = [...new Set((posts ?? []).map((p: any) => p.author_id as string))]
  const names = new Map<string, string>()
  if (authorIds.length > 0) {
    const { data: rows, error: namesError } = await supabase.rpc("discussion_author_names", { p_user_ids: authorIds })
    if (namesError) console.error("[discussions] author usernames unavailable:", namesError.message)
    for (const r of (rows ?? []) as { user_id: string; username: string }[]) names.set(r.user_id, r.username)
  }
  // The viewer may always read their own username, so their own posts carry it
  // even before that function exists.
  if (!names.has(userId)) {
    const { data: mine } = await supabase.from("arcade_players").select("username").eq("user_id", userId).maybeSingle()
    if (mine?.username) names.set(userId, mine.username)
  }
  const postsWithNames = (posts ?? []).map((p: any) => ({ ...p, author_name: names.get(p.author_id) ?? null }))

  return (
    <DiscussionThreadClient
      topic={topic}
      initialPosts={postsWithNames}
      currentUser={user}
      initialUserVotes={userVotes}
    />
  )
}
