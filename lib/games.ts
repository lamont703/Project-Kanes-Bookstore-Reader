/**
 * The Komet arcade: every game the /games hub lists.
 *
 * A game with no `href` is shown as "Coming soon" — it has a card on the hub
 * but nothing to link to yet. Adding a finished game means giving it an href
 * and building its page under app/(marketing)/games/.
 */

export interface GameEntry {
    slug: string
    title: string
    tagline: string
    description: string
    /** Card art. Omitted for a game whose art has not been supplied yet. */
    image?: string
    /** Route of the playable game. Omitted while the game is unbuilt. */
    href?: string
    /** Which part of the art to keep when the card crops it. */
    imagePosition?: string
}

export const GAMES: GameEntry[] = [
    {
        slug: "snaked-out",
        title: "Kane's Snaked Out",
        tagline: "Retro arcade",
        description:
            "You are the snake. Eat the people of Kane's World to grow, learn which of Kane's 12 children grow you and which shrink you, and never, ever eat Kane.",
        image: "/games/snaked-out/cover.webp",
        imagePosition: "top",
        href: "/games/snaked-out",
    },
    {
        slug: "solitaire",
        title: "Kane's Solitaire",
        tagline: "Card game",
        description:
            "Classic solitaire on Kane's table, with a deck full of faces from Kane's World. Build all four suits from Ace to King.",
        image: "/games/solitaire/cover-2.webp",
        href: "/games/solitaire",
    },
    {
        slug: "keys-to-bricks",
        title: "Kane's Keys to Bricks",
        tagline: "Puzzle",
        description:
            "Twelve kinds of brick, falling faster every level. Turn them, stack them and clear the lines before the wall reaches the top.",
        image: "/games/keys-to-bricks/cover-2.webp",
        href: "/games/keys-to-bricks",
    },
]
