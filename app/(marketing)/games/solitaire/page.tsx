import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { Leaderboard } from "@/components/games/leaderboard"
import { SolitaireGame, SolitaireLogo } from "@/components/games/solitaire/solitaire-game"
import { canonicalUrl } from "@/lib/hosts"

export const metadata: Metadata = {
    title: "Kane's Solitaire | Komet Arcade",
    description: "Classic solitaire with a deck full of characters from Kane's World. Free to play in your browser.",
    alternates: { canonical: canonicalUrl("/games/solitaire") },
}

export default function SolitairePage() {
    return (
        <div className="bg-[radial-gradient(ellipse_at_top,#1d2240_0%,transparent_65%)] px-3 py-6 md:py-10">
            <div className="container mx-auto mb-2 max-w-5xl">
                <Link
                    href="/games"
                    className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-primary"
                >
                    <ArrowLeft className="size-4" /> All games
                </Link>
            </div>
            <div className="mb-4 flex justify-center">
                <SolitaireLogo className="h-auto w-56 sm:w-72" />
            </div>
            <SolitaireGame />
            <p className="mx-auto mt-6 max-w-5xl text-center text-sm text-muted-foreground">
                Drag cards to move them, or tap a card to send it to the best spot. Build the four suits up from Ace to
                King to win.
            </p>
            <Leaderboard game="solitaire" className="mt-8" />
        </div>
    )
}
