import type { Metadata } from "next"
import Link from "next/link"
import { Press_Start_2P } from "next/font/google"
import { ArrowLeft } from "lucide-react"

import { Leaderboard } from "@/components/games/leaderboard"
import { SnakedOutGame } from "@/components/games/snaked-out/snaked-out-game"
import { canonicalUrl } from "@/lib/hosts"

// The arcade font is loaded here rather than in the root layout, so only the
// game pays for it.
const arcade = Press_Start_2P({ weight: "400", subsets: ["latin"], variable: "--font-arcade" })

export const metadata: Metadata = {
    title: "Kane's Snaked Out | Komet Arcade",
    description:
        "You are the snake. Eat the people of Kane's World to grow, learn which of Kane's 12 children grow you and which shrink you, and never eat Kane.",
    alternates: { canonical: canonicalUrl("/games/snaked-out") },
}

export default function SnakedOutPage() {
    return (
        <div className={`${arcade.variable} bg-[radial-gradient(ellipse_at_top,#2a0f33_0%,transparent_60%)] px-4 py-6 md:py-10`}>
            <div className="container mx-auto mb-4 max-w-5xl">
                <Link
                    href="/games"
                    className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-primary"
                >
                    <ArrowLeft className="size-4" /> All games
                </Link>
            </div>
            <SnakedOutGame />
            <Leaderboard game="snaked-out" className="mt-8 font-sans" />
        </div>
    )
}
