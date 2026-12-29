import type { Metadata } from "next"
import Image from "next/image"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { Leaderboard } from "@/components/games/leaderboard"
import { KeysToBricksGame } from "@/components/games/keys-to-bricks/keys-to-bricks-game"
import { canonicalUrl } from "@/lib/hosts"

export const metadata: Metadata = {
    title: "Kane's Keys to Bricks | Komet Arcade",
    description: "Stack Kane's bricks, clear the lines and keep the wall from reaching the top. Free to play in your browser.",
    alternates: { canonical: canonicalUrl("/games/keys-to-bricks") },
}

export default function KeysToBricksPage() {
    return (
        <div className="bg-[radial-gradient(ellipse_at_top,#2b2108_0%,transparent_60%)] px-3 py-6 md:py-10">
            <div className="container mx-auto mb-2 max-w-3xl">
                <Link
                    href="/games"
                    className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-primary"
                >
                    <ArrowLeft className="size-4" /> All games
                </Link>
            </div>
            <div className="mb-4 flex justify-center">
                <Image
                    src="/games/keys-to-bricks/title.webp"
                    alt="Kane's Keys to Bricks"
                    width={900}
                    height={560}
                    className="h-auto w-56 sm:w-72"
                    priority
                />
            </div>
            <KeysToBricksGame />
            <Leaderboard game="keys-to-bricks" className="mt-8" />
        </div>
    )
}
