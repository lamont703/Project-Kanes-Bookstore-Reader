"use client"

/**
 * The cookie consent banner and its settings panel.
 *
 * Shown until the visitor chooses; reopened from "Cookie settings" in the
 * footer. Accept and Reject are styled identically on purpose: rejecting must
 * be as easy as accepting.
 *
 * It sits at z-[80], under the games' full-screen stage (z-[90]), so it never
 * covers a game being played; it is there again when the player exits.
 */

import * as React from "react"
import Link from "next/link"
import { Cookie, X } from "lucide-react"
import { Switch } from "@/components/ui/switch"
import {
    CONSENT_OPEN_EVENT,
    hasGlobalPrivacyControl,
    readConsent,
    writeConsent,
} from "@/lib/consent"
import { cn } from "@/lib/utils"
import { SEARCH_LOG_ENABLED, TRACKING_ENABLED } from "@/lib/analytics/config"

/**
 * The wording, in three versions: the search log on (which needs tracking on
 * too), tracking on, and neither. Each matches what the Privacy Policy says
 * at that stage.
 */
const WORDING = SEARCH_LOG_ENABLED
    ? {
          // Approved by Lamont 2026-12-30 (docs/site-search-report-plan.md, section 5).
          // Shown only once the search log is switched on, with the policy wording live.
          intro: "We use necessary cookies to run the site: sign-in, your cart and checkout. With your OK we'd also like to record which pages, books and products you look at, to improve the store, and, if you're signed in, save that to your account so we can tailor what we send you. Nothing optional runs unless you turn it on, except that we count what's typed in the search box, with nothing that identifies you.",
          analytics: "Records the pages, books and products you look at and what you add to your cart. Not linked to your account. Helps us improve the store.",
          marketing: "If you're signed in, saves what you browse and search to your account, including browsing on this device since you turned this on, so we can tailor our emails and offers. Turn it off any time; unsubscribe from emails any time.",
          marketingGpc: "Your browser sends a Global Privacy Control signal, so this starts off. Turn it on only if you want your browsing saved to your account.",
      }
    : TRACKING_ENABLED
    ? {
          intro: "We use necessary cookies to run the site: sign-in, your cart and checkout. With your OK we'd also like to record which pages, books and products you look at, to improve the store, and, if you're signed in, save that to your account so we can tailor what we send you. Nothing optional runs unless you turn it on.",
          analytics: "Records the pages, books and products you look at, what you search for and what you add to your cart. Not linked to your account. Helps us improve the store.",
          marketing: "If you're signed in, saves what you browse to your account, including browsing on this device since you turned this on, so we can tailor our emails and offers. Turn it off any time; unsubscribe from emails any time.",
          marketingGpc: "Your browser sends a Global Privacy Control signal, so this starts off. Turn it on only if you want your browsing saved to your account.",
      }
    : {
          intro: "We use necessary cookies to run the site: sign-in, your cart and checkout. With your OK we'd also like to measure how the site is used and tailor what we send you. Nothing optional runs unless you turn it on.",
          analytics: "Counts visits and which pages, books and games people use, so we can improve the site.",
          marketing: "Uses what you browse to tailor our emails and offers. You can unsubscribe from emails at any time.",
          marketingGpc: "Off: your browser sends a Global Privacy Control signal, and we honour it.",
      }

/** Before tracking is on, GPC locks the marketing switch off. After, it only sets where it starts. */
const GPC_LOCKS_MARKETING = !TRACKING_ENABLED

// The theme's default "off" track is near-black, invisible on this panel.
const offSwitch = "data-[state=unchecked]:bg-zinc-600"

const choiceButton =
    "inline-flex h-10 flex-1 items-center justify-center rounded-md border-2 border-secondary bg-secondary px-4 text-sm font-semibold text-black transition-colors hover:bg-secondary/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:flex-none"

export function CookieBanner() {
    const [open, setOpen] = React.useState(false)
    const [managing, setManaging] = React.useState(false)
    const [analytics, setAnalytics] = React.useState(false)
    const [marketing, setMarketing] = React.useState(false)
    const [gpc, setGpc] = React.useState(false)

    React.useEffect(() => {
        setGpc(hasGlobalPrivacyControl())
        if (!readConsent()) setOpen(true)
        const reopen = () => {
            const current = readConsent()
            setAnalytics(current?.analytics ?? false)
            setMarketing(current?.marketing ?? false)
            setManaging(true)
            setOpen(true)
        }
        window.addEventListener(CONSENT_OPEN_EVENT, reopen)
        return () => window.removeEventListener(CONSENT_OPEN_EVENT, reopen)
    }, [])

    const save = (choice: { analytics: boolean; marketing: boolean }) => {
        writeConsent(choice)
        setOpen(false)
        setManaging(false)
    }

    if (!open) return null

    // Closing without choosing counts as no to everything nonessential, but is
    // not stored, so the banner asks again on the next visit.
    const dismiss = () => {
        setOpen(false)
        setManaging(false)
    }

    return (
        <div
            role="dialog"
            aria-modal="false"
            aria-labelledby="cookie-banner-title"
            className="fixed inset-x-0 bottom-0 z-[80] p-3 sm:p-4"
        >
            <div className="mx-auto max-w-3xl rounded-xl border border-secondary/40 bg-[#0b0b14]/95 p-4 text-sm text-zinc-200 shadow-[0_0_32px_rgba(250,204,21,0.15)] backdrop-blur sm:p-5">
                <div className="flex items-start gap-3">
                    <Cookie className="mt-0.5 size-5 shrink-0 text-secondary" aria-hidden />
                    <div className="min-w-0 flex-1">
                        <h2 id="cookie-banner-title" className="font-display text-xl tracking-wider text-secondary">
                            YOUR PRIVACY CHOICES
                        </h2>
                        <p className="mt-1 leading-relaxed text-zinc-300">
                            {WORDING.intro} See our{" "}
                            <Link href="/privacy-policy" className="text-secondary underline underline-offset-2">
                                Privacy Policy
                            </Link>
                            .
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={dismiss}
                        className="-m-1 rounded p-1 text-zinc-400 hover:text-zinc-100"
                        aria-label="Close without choosing"
                    >
                        <X className="size-4" />
                    </button>
                </div>

                {managing && (
                    <ul className="mt-4 space-y-3 border-t border-white/10 pt-4">
                        <Row title="Necessary" detail="Sign-in, cart, checkout, security and remembering this choice. Always on.">
                            <Switch checked disabled aria-label="Necessary cookies, always on" className={offSwitch} />
                        </Row>
                        <Row title="Analytics" detail={WORDING.analytics}>
                            <Switch checked={analytics} onCheckedChange={setAnalytics} aria-label="Analytics" className={offSwitch} />
                        </Row>
                        <Row
                            title="Marketing"
                            detail={
                                gpc && (GPC_LOCKS_MARKETING || !marketing) ? WORDING.marketingGpc : WORDING.marketing
                            }
                        >
                            <Switch
                                checked={marketing && !(gpc && GPC_LOCKS_MARKETING)}
                                className={offSwitch}
                                disabled={gpc && GPC_LOCKS_MARKETING}
                                onCheckedChange={setMarketing}
                                aria-label="Marketing"
                            />
                        </Row>
                    </ul>
                )}

                <div className={cn("mt-4 flex flex-wrap items-center gap-2", managing ? "justify-end" : "sm:justify-end")}>
                    {managing ? (
                        <button type="button" className={choiceButton} onClick={() => save({ analytics, marketing })}>
                            Save choices
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="mr-auto order-last w-full text-center text-xs text-zinc-300 underline underline-offset-2 hover:text-zinc-100 sm:order-none sm:w-auto"
                            onClick={() => setManaging(true)}
                        >
                            Manage choices
                        </button>
                    )}
                    <button type="button" className={choiceButton} onClick={() => save({ analytics: false, marketing: false })}>
                        Reject optional
                    </button>
                    <button type="button" className={choiceButton} onClick={() => save({ analytics: true, marketing: true })}>
                        Accept all
                    </button>
                </div>
            </div>
        </div>
    )
}

function Row({ title, detail, children }: { title: string; detail: string; children: React.ReactNode }) {
    return (
        <li className="flex items-start justify-between gap-4">
            <div>
                <div className="font-semibold text-zinc-100">{title}</div>
                <div className="text-xs leading-relaxed text-zinc-400">{detail}</div>
            </div>
            <div className="pt-0.5">{children}</div>
        </li>
    )
}
