import type { Metadata } from "next"
import Image from "next/image"
import Link from "next/link"
import { Gamepad2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { canonicalUrl } from "@/lib/hosts"
import { GAMES } from "@/lib/games"

export const metadata: Metadata = {
    title: "Games | Kane's Komet Bookstore",
    description: "Play Kane's Snaked Out and more Komet arcade games, free in your browser.",
    alternates: { canonical: canonicalUrl("/games") },
}

export default function GamesPage() {
    return (
        <div className="container mx-auto px-4 py-12 md:py-20">
            <header className="mb-10 text-center md:mb-14">
                <h1 className="font-display text-5xl uppercase tracking-wider md:text-7xl">
                    <span className="text-primary">Komet</span> <span className="text-secondary">Arcade</span>
                </h1>
                <p className="mx-auto mt-4 max-w-2xl text-muted-foreground">
                    Games from Kane&apos;s World. Free to play, right in your browser.
                </p>
            </header>

            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {GAMES.map((game) => {
                    const card = (
                        <article className="group flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-primary/60">
                            <div className="relative aspect-[4/3] overflow-hidden bg-muted">
                                {game.image ? (
                                    <Image
                                        src={game.image}
                                        alt={`${game.title} game screen`}
                                        fill
                                        sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                                        className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                                        style={{ objectPosition: game.imagePosition ?? "center" }}
                                    />
                                ) : (
                                    <div className="flex h-full flex-col items-center justify-center gap-3 text-muted-foreground">
                                        <Gamepad2 className="size-12" aria-hidden="true" />
                                        <span className="font-display text-2xl uppercase tracking-wider">Coming soon</span>
                                    </div>
                                )}
                            </div>
                            <div className="flex flex-1 flex-col gap-2 p-5">
                                <span className="text-xs font-semibold uppercase tracking-widest text-secondary">
                                    {game.tagline}
                                </span>
                                <h2 className="font-display text-3xl uppercase tracking-wider">{game.title}</h2>
                                <p className="flex-1 text-sm text-muted-foreground">{game.description}</p>
                                {game.href ? (
                                    // A span, not a button: the whole card is already the link,
                                    // and a button inside an <a> is invalid HTML.
                                    <Button asChild className="mt-3 w-full">
                                        <span>Play now</span>
                                    </Button>
                                ) : (
                                    <Button className="mt-3 w-full" variant="outline" disabled>
                                        Coming soon
                                    </Button>
                                )}
                            </div>
                        </article>
                    )

                    return game.href ? (
                        <Link key={game.slug} href={game.href} className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            {card}
                        </Link>
                    ) : (
                        <div key={game.slug}>{card}</div>
                    )
                })}
            </div>
        </div>
    )
}
