"use client"

import { findSection, sectionCards, sectionHidden, setting, type PageDocument } from "@/lib/page-model"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { BookClubSelectionCard } from "@/components/book-club-selection-card"
import { Star, Check, Crown, Clock, Video, MapPin, Users, Globe, Calendar } from "lucide-react"
import Link from "next/link"
import Image from "next/image"
import { SubscriptionModal } from "@/components/subscription-modal"
import { RejoinModal } from "@/components/rejoin-modal"
import { hasAccess, type MembershipState } from "@/lib/book-club/membership"
import { useAuth } from "@/context/auth-context"
import { RsvpModal } from "@/app/book-club/events/rsvp-modal"

interface BookClubContentProps {
    currentSelection: any
    upcomingSelections: any[]
    pastSelections: any[]
    events: any[]
    subscription: any
    /** From membershipState() on the server: which call to action to show. */
    membership: MembershipState
    eligibleBooks: any[]
    userRsvps?: string[]
    /** Editable page copy. Null when the database has not been seeded. */
    copy?: PageDocument | null
}



/**
 * The benefits as they were before they became editable.
 *
 * Still the fallback, and only that: it is what an unseeded database renders,
 * exactly as the copyOf() defaults below do for the headings. Once the section
 * has card blocks these are never read.
 */
const bookClubBenefits = [
    {
        title: "Official Komet T-Shirt",
        description: "Receive an exclusive Kane's Komet Book Club Membership T-Shirt as part of your welcome package.",
    },
    {
        title: "2 Free E-Books",
        description: "Select any 2 titles from the Kane's Komet Book Club Collection to instantly kickstart your digital library.",
    },
    {
        title: "Surprise Gift Item",
        description: "Unbox Mystery item along with your membership kit.",
    },
    {
        title: "Kane Dealer Code (35% OFF)",
        description: "Get a special code that grants you 35% off all future purchases when used at checkout.",
    },
    {
        title: "$3.99/mo E-Book Access",
        description: "Enjoy ongoing access to 1 E-Komet Book per month for just $3.99/month. Cancel anytime.",
    },
    {
        title: "Community Access",
        description: "Join exclusive book club discussions and member-only events with authors and fellow readers.",
    },
]

/**
 * Editable copy for this page, addressed by section id. Falls back to the
 * wording that used to be hardcoded here, so an unseeded database renders the
 * page as before rather than blank.
 */
function copyOf(
    doc: PageDocument | null | undefined,
    sectionId: string,
    key: string,
    fallback: string,
): string {
    return setting(findSection(doc ?? null, sectionId), key) || fallback
}

export function BookClubContent({
    currentSelection,
    upcomingSelections,
    pastSelections,
    events,
    subscription,
    membership,
    eligibleBooks,
    userRsvps = [],
    copy = null
}: BookClubContentProps) {
    const [isModalOpen, setIsModalOpen] = useState(false)
    const [isRejoinOpen, setIsRejoinOpen] = useState(false)
    const { user } = useAuth()
    // Was plan === 'premium' alone, which treated a cancelled or past-due member
    // as in — no join button, while the middleware shut them out of the member
    // pages. Access is plan premium AND status active, as everywhere else.
    const isMember = hasAccess(membership)
    const canRejoin = membership === 'rejoin'

    /**
     * The benefit cards, from the page document when it has them.
     *
     * editId is what the page editor's click-to-edit overlay locates a card by;
     * the fallback rows have none, because there is no field to jump to when the
     * copy is coming from this file rather than the database.
     */
    /**
     * The free picks actually put in front of a member.
     *
     * How many is a page setting rather than the hardcoded 5 it used to be, so
     * the admin can show the whole eligible list or deliberately feature a few.
     * A missing or nonsense value falls back to 5, which is what this rendered
     * before the setting existed.
     *
     * The order comes from the query, which now sorts by display_order — the
     * Book Club page editor writes that.
     */
    const rawLimit = Number(copyOf(copy, "bookclub-free-books", "displayCount", ""))
    const freePickLimit = Number.isInteger(rawLimit) && rawLimit > 0 ? rawLimit : 5
    const freePicks: any[] = (eligibleBooks ?? []).slice(0, freePickLimit)

    const cards = sectionCards(findSection(copy ?? null, "bookclub-benefits"))
    const benefits = cards.length
        ? cards.map((c) => ({ id: c.id, editId: c.id, title: c.title, description: c.body }))
        : bookClubBenefits.map((b, i) => ({
              id: `fallback-${i}`,
              editId: undefined,
              title: b.title,
              description: b.description,
          }))

    return (
        <div className="animate-in fade-in duration-500">
            {/* Hero Section */}
            {!sectionHidden(copy, "bookclub-hero") && (
            <section
                data-edit-section="bookclub-hero"
                className="relative overflow-hidden border-b border-border -mt-12 mb-12"
            >
                <div className="absolute inset-0 bg-gradient-to-b from-orange-600/10 via-background to-background" />
                <div className="container relative mx-auto px-4 py-20 md:py-32">
                    <div className="max-w-4xl mx-auto text-center space-y-8">
                        <div className="inline-flex items-center gap-2 bg-orange-600/10 text-orange-500 border border-orange-500/30 px-4 py-2 rounded-full">
                            <Crown className="w-4 h-4" />
                            <span className="text-xs font-bold tracking-widest uppercase">Premium Access</span>
                        </div>

                        <div className="inline-block px-10 py-12 md:px-16 md:py-16 neon-sign-board mx-auto">
                            <h1 className="flex flex-col items-center gap-2">
                                <span
                                    className="komet-neon-text komet-neon-text-flicker text-5xl md:text-7xl lg:text-8xl"
                                    data-edit-setting="bookclub-hero:headingPrimary"
                                >
                                    {copyOf(copy, "bookclub-hero", "headingPrimary", "KANE'S KOMET")}
                                </span>
                                <span
                                    className="komet-neon-text text-6xl md:text-8xl lg:text-9xl"
                                    data-edit-setting="bookclub-hero:headingSecondary"
                                >
                                    {copyOf(copy, "bookclub-hero", "headingSecondary", "BOOK CLUB")}
                                </span>
                            </h1>
                        </div>

                        <p
                            className="text-xl md:text-2xl text-muted-foreground max-w-2xl mx-auto leading-relaxed"
                            data-edit-setting="bookclub-hero:intro"
                        >
                            {copyOf(copy, "bookclub-hero", "intro", "Unlock the full Komet Book experience.")}
                        </p>

                        {canRejoin ? (
                            <div className="flex flex-col items-center justify-center gap-2">
                                <div className="flex items-baseline gap-2">
                                    <span className="font-display text-6xl text-primary">$3.99</span>
                                    <span className="text-xl text-muted-foreground">to rejoin</span>
                                </div>
                                <p className="text-lg text-muted-foreground">No new enrollment fee • Cancel anytime</p>
                            </div>
                        ) : (
                            <div className="flex flex-col items-center justify-center gap-2">
                                <div className="flex items-baseline gap-2">
                                    <span className="font-display text-6xl text-primary">$49.99</span>
                                    <span className="text-xl text-muted-foreground">initial</span>
                                </div>
                                <p className="text-lg text-muted-foreground">then $3.99/month • Cancel anytime</p>
                            </div>
                        )}

                        {canRejoin ? (
                            <Button size="lg" className="text-lg px-10 animate-pulse-glow" onClick={() => setIsRejoinOpen(true)}>
                                <Star className="w-5 h-5 mr-2" />
                                Rejoin for $3.99
                            </Button>
                        ) : !isMember ? (
                            <Button size="lg" className="text-lg px-10 animate-pulse-glow" onClick={() => setIsModalOpen(true)}>
                                <Star className="w-5 h-5 mr-2" />
                                Subscribe Now
                            </Button>
                        ) : (
                            <div className="inline-flex items-center gap-2 bg-secondary/20 text-secondary border border-secondary/30 px-6 py-3 rounded-lg">
                                <Check className="w-5 h-5" />
                                <span className="font-medium">Active Member</span>
                            </div>
                        )}
                    </div>
                </div>
            </section>
            )}

            <div className="container mx-auto px-4">
                {/* Current Selection */}
                {currentSelection && (
                    <section className="mb-16">
                        <div className="mb-8">
                            <h2 className="font-display text-4xl md:text-5xl tracking-wider mb-2">
                                <span className="text-primary">THIS MONTH'S</span> SELECTION
                            </h2>
                        </div>
                        <BookClubSelectionCard
                            selection={{
                                ...currentSelection,
                                discussionDate: new Date(currentSelection.discussion_date)
                            }}
                            book={{
                                id: currentSelection.books?.id ?? "",
                                title: currentSelection.books?.title ?? "Unknown Title",
                                author: currentSelection.books?.author ?? "Unknown Author",
                                coverImage: currentSelection.books?.cover_image_url || "/placeholder.webp",
                                price: 0,
                                genre: currentSelection.books?.genre ?? "",
                                description: currentSelection.books?.description ?? "",
                                variants: []
                            }}
                            isMember={isMember}
                        />
                    </section>
                )}

                {/* Benefits Grid */}
                {!sectionHidden(copy, "bookclub-benefits") && (
                <section data-edit-section="bookclub-benefits" className="mb-16">
                    <div className="mb-8 text-center">
                        <h2 className="font-display text-4xl md:text-5xl tracking-wider mb-2">
                            <span className="text-secondary" data-edit-setting="bookclub-benefits:headingPrimary">
                                {copyOf(copy, "bookclub-benefits", "headingPrimary", "MEMBERSHIP")}
                            </span>{" "}
                            <span data-edit-setting="bookclub-benefits:headingSecondary">
                                {copyOf(copy, "bookclub-benefits", "headingSecondary", "BENEFITS")}
                            </span>
                        </h2>
                    </div>
                    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {benefits.map((benefit) => (
                            <Card
                                key={benefit.id}
                                data-edit-id={benefit.editId}
                                className="p-6 bg-card/50 backdrop-blur border-border"
                            >
                                <div className="flex items-start gap-4">
                                    <Check className="w-5 h-5 text-primary mt-1" />
                                    <div>
                                        <h3 className="font-display text-lg tracking-wide mb-2">{benefit.title}</h3>
                                        <p className="text-sm text-muted-foreground leading-relaxed">{benefit.description}</p>
                                    </div>
                                </div>
                            </Card>
                        ))}
                    </div>
                </section>
                )}

                {/* Eligible Books Display (Pick 2) */}
                {freePicks.length > 0 && !sectionHidden(copy, "bookclub-free-books") && (
                    <section
                        data-edit-section="bookclub-free-books"
                        className="mb-24 px-6 py-16 rounded-3xl bg-secondary/5 border border-secondary/20 relative overflow-hidden"
                    >
                        <div className="absolute top-0 right-0 w-64 h-64 bg-secondary/10 blur-3xl rounded-full -translate-y-1/2 translate-x-1/2" />

                        <div className="relative text-center mb-16 max-w-2xl mx-auto">
                            <h2 className="font-display text-4xl md:text-5xl tracking-wider mb-4 uppercase">
                                <span data-edit-setting="bookclub-free-books:heading">
                                    {copyOf(copy, "bookclub-free-books", "heading", "CHOOSE YOUR 2 FREE E-BOOKS")}
                                </span>
                            </h2>
                            <p className="text-muted-foreground text-lg" data-edit-setting="bookclub-free-books:intro">
                                {copyOf(copy, "bookclub-free-books", "intro", "Pick any two eligible titles to keep forever.")}
                            </p>
                        </div>

                        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-8 md:gap-12 max-w-6xl mx-auto">
                            {freePicks.map((book: any) => (
                                <div key={book.id} className="group relative">
                                    <div className="relative aspect-[2/3] rounded-xl overflow-hidden shadow-2xl transition-all duration-500 group-hover:scale-105 group-hover:-translate-y-2 border-2 border-transparent group-hover:border-secondary/50">
                                        <Image
                                            src={book.cover_image_url || "/placeholder.webp"}
                                            alt={book.title}
                                            fill
                                            className="object-cover"
                                        />
                                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-end p-4">
                                            <p className="text-xs font-bold text-secondary uppercase tracking-widest mb-1">Available</p>
                                            <h4 className="text-white font-display text-sm leading-tight">{book.title}</h4>
                                        </div>
                                    </div>
                                    <div className="mt-4 text-center">
                                        <h3 className="font-display text-base tracking-wide line-clamp-1">{book.title}</h3>
                                        <p className="text-xs text-muted-foreground italic mt-1 font-medium">{book.author}</p>
                                    </div>
                                    <div className="absolute -top-3 -right-3 w-10 h-10 bg-secondary rounded-full flex items-center justify-center text-secondary-foreground shadow-lg scale-0 group-hover:scale-100 transition-transform duration-300">
                                        <Star className="w-5 h-5 fill-current" />
                                    </div>
                                </div>
                            ))}
                        </div>
                    </section>
                )}


                {/* Past Selections */}
                {pastSelections && pastSelections.length > 0 && (
                    <section className="mb-24 overflow-hidden">
                        <div className="mb-12">
                            <h2 className="font-display text-4xl md:text-5xl tracking-wider mb-2">
                                <span className="text-muted-foreground">PAST MONTHLY</span> SELECTIONS
                            </h2>
                            <p className="text-muted-foreground">Explore our previous monthly featured collections</p>
                        </div>
                        <div className="flex gap-6 overflow-x-auto pb-8 custom-scrollbar snap-x snap-mandatory -mx-4 px-4 md:-mx-0 md:px-0">
                            {pastSelections.slice(0, 5).map((selection) => (
                                <div key={selection.id} className="flex-shrink-0 w-[280px] md:w-[350px] snap-start">
                                    <BookClubSelectionCard
                                        selection={{
                                            ...selection,
                                            discussionDate: new Date(selection.discussion_date)
                                        }}
                                        book={{
                                            id: selection.books?.id ?? "",
                                            title: selection.books?.title ?? "Unknown Title",
                                            author: selection.books?.author ?? "Unknown Author",
                                            coverImage: selection.books?.cover_image_url || "/placeholder.webp",
                                            price: 0,
                                            genre: selection.books?.genre ?? "",
                                            description: selection.books?.description ?? "",
                                            variants: []
                                        }}
                                        isMember={isMember}
                                        isCompact={true}
                                    />
                                </div>
                            ))}
                        </div>
                    </section>
                )}


                {/* Events Section */}
                <section className="mb-16">
                    <div className="mb-8">
                        <h2 className="font-display text-4xl md:text-5xl tracking-wider mb-2">
                            <span className="text-secondary">ELITE</span> EVENTS
                        </h2>
                    </div>
                    <div className="grid md:grid-cols-2 gap-6">
                        {events.length > 0 ? (
                            events.map((event) => (
                                <Card key={event.id} className="p-0 bg-card/50 backdrop-blur border-border flex flex-col overflow-hidden group hover:border-primary/50 transition-all duration-300">
                                    {event.cover_image_url && (
                                        <div className="relative w-full h-56 overflow-hidden">
                                            <Image 
                                                src={event.cover_image_url} 
                                                alt={event.title} 
                                                fill 
                                                className="object-cover transition-transform duration-700 group-hover:scale-110"
                                            />
                                            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                                        </div>
                                    )}
                                    <div className="p-8 flex flex-col flex-1">
                                        <div className="mb-6">
                                            <div className="flex items-center gap-3 mb-3">
                                                <div className="bg-primary/10 text-primary px-3 py-1 rounded-full text-xs font-bold tracking-widest flex items-center gap-2">
                                                    <Calendar className="w-3.5 h-3.5" />
                                                    {new Date(event.date.replace(/-/g, '/')).toLocaleDateString("en-US", { month: 'long', day: 'numeric', year: 'numeric' })}
                                                </div>
                                                {event.is_public ? (
                                                    <span className="text-[10px] font-bold uppercase tracking-widest text-green-400 bg-green-400/10 px-2 py-1 rounded border border-green-400/20 flex items-center gap-1">
                                                        <Globe className="w-3 h-3" /> Public
                                                    </span>
                                                ) : (
                                                    <span className="text-[10px] font-bold uppercase tracking-widest text-yellow-500 bg-yellow-500/10 px-2 py-1 rounded border border-yellow-500/20 flex items-center gap-1">
                                                        <Crown className="w-3 h-3" /> Members
                                                    </span>
                                                )}
                                            </div>
                                            <h3 className="font-display text-3xl tracking-wide mb-3 group-hover:text-primary transition-colors">{event.title}</h3>
                                            <p className="text-muted-foreground text-sm leading-relaxed line-clamp-3">
                                                {event.description}
                                            </p>
                                        </div>
                                        
                                        <div className="mt-auto space-y-3 text-sm border-t border-border/50 pt-6">
                                            <div className="flex items-center gap-4 text-muted-foreground">
                                                <div className="w-8 h-8 rounded-full bg-secondary/10 flex items-center justify-center">
                                                    <Clock className="w-4 h-4 text-secondary" />
                                                </div>
                                                <span className="font-medium">{event.time}</span>
                                            </div>
                                            <div className="flex items-center gap-4 text-muted-foreground">
                                                <div className="w-8 h-8 rounded-full bg-secondary/10 flex items-center justify-center">
                                                    <MapPin className="w-4 h-4 text-secondary" />
                                                </div>
                                                <span className="font-medium">{event.location}</span>
                                            </div>
                                            <div className="flex items-center gap-4 text-muted-foreground">
                                                <div className="w-8 h-8 rounded-full bg-secondary/10 flex items-center justify-center">
                                                    <Users className="w-4 h-4 text-secondary" />
                                                </div>
                                                <span className="font-medium">{event.attendee_count || 0} explorers scheduled</span>
                                            </div>
                                        </div>
                                        
                                        <div className="mt-8 pt-6 border-t border-border/30">
                                            <RsvpModal
                                                eventId={event.id}
                                                eventTitle={event.title}
                                                isPublic={event.is_public}
                                                currentUser={user}
                                                alreadyRsvped={userRsvps.includes(event.id)}
                                            />
                                        </div>
                                    </div>
                                </Card>
                            ))
                        ) : (
                            <Card className="col-span-full p-20 border-dashed border-2 border-border/30 bg-card/20 text-center flex flex-col items-center justify-center">
                                <div className="w-20 h-20 rounded-full bg-muted/30 flex items-center justify-center mb-6">
                                    <Calendar className="w-10 h-10 text-muted-foreground/30" />
                                </div>
                                <h3 className="font-display text-4xl tracking-widest uppercase mb-4 opacity-50">Clear Galactic Skies</h3>
                                <p className="text-muted-foreground max-w-md mx-auto">No upcoming event signals detected in this sector of the galaxy. Check back soon for future transmissions.</p>
                            </Card>
                        )}
                    </div>
                </section>
            </div>

            <SubscriptionModal
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
                onRejoinAvailable={() => {
                    setIsModalOpen(false)
                    setIsRejoinOpen(true)
                }}
            />
            <RejoinModal
                isOpen={isRejoinOpen}
                onClose={() => setIsRejoinOpen(false)}
                onNeedsFullJoin={() => {
                    setIsRejoinOpen(false)
                    setIsModalOpen(true)
                }}
            />
        </div>
    )
}
