"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js"
import { loadStripe } from "@stripe/stripe-js"
import { Check, Loader2, RotateCcw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { createClient } from "@/lib/supabase/client"
import { useAuth } from "@/context/auth-context"
import { useViewAsGuard } from "@/hooks/use-view-as-guard"
import { STRIPE_PUBLISHABLE_KEY, assertStripeMode } from "@/lib/stripe-config"
import { functionError } from "@/lib/book-club/membership"

assertStripeMode()
const stripePromise = loadStripe(STRIPE_PUBLISHABLE_KEY)

/**
 * Rejoining the Book Club for someone who already paid the $49.99.
 *
 * The browser asks; the rejoin-subscription Edge Function decides. It checks
 * eligibility against Stripe, retires any old past-due subscription so it can
 * never be retried, and returns the payment for ONE $3.99 charged now. Nothing
 * here is trusted for eligibility or price.
 *
 * Access returns when the Stripe webhook sees the payment and marks the row
 * active — this modal only waits for that and then refreshes the page.
 */

type Step = "confirm" | "pay" | "activating" | "done" | "blocked"

interface Blocked {
    title: string
    message: string
    action?: { label: string; href?: string; onClick?: () => void }
}

export function RejoinModal({
    isOpen,
    onClose,
    onNeedsFullJoin,
}: {
    isOpen: boolean
    onClose: () => void
    /** The server says they never paid the $49.99 — hand over to the normal join. */
    onNeedsFullJoin?: () => void
}) {
    const supabase = useMemo(() => createClient(), [])
    const router = useRouter()
    const { user } = useAuth()
    const blockedByViewAs = useViewAsGuard()

    const [step, setStep] = useState<Step>("confirm")
    const [loading, setLoading] = useState(false)
    const [clientSecret, setClientSecret] = useState<string | null>(null)
    const [blocked, setBlocked] = useState<Blocked | null>(null)
    const [slow, setSlow] = useState(false)

    // Fresh start each time it opens.
    useEffect(() => {
        if (isOpen) {
            setStep("confirm")
            setClientSecret(null)
            setBlocked(null)
            setSlow(false)
        }
    }, [isOpen])

    const block = (b: Blocked) => {
        setBlocked(b)
        setStep("blocked")
    }

    const start = async () => {
        if (!user) {
            router.push("/login?redirect=/book-club")
            return
        }
        // Rejoining from a View As session would bill the admin, not the member.
        if (blockedByViewAs("Rejoining is")) return

        setLoading(true)
        try {
            const { data, error } = await supabase.functions.invoke("rejoin-subscription", { method: "POST" })

            if (error) {
                const { code, message } = await functionError(error)
                switch (code) {
                    case "NOT_ELIGIBLE":
                        return block({
                            title: "Join the Book Club",
                            message,
                            action: onNeedsFullJoin ? { label: "See how to join", onClick: onNeedsFullJoin } : undefined,
                        })
                    case "ALREADY_ACTIVE":
                        router.refresh()
                        return block({ title: "You're already in", message })
                    case "PENDING_CANCELLATION":
                        return block({
                            title: "Your membership is still running",
                            message,
                            action: { label: "Go to my dashboard", href: "/dashboard" },
                        })
                    default:
                        // No code means the request never got a proper answer
                        // (offline, or the function unreachable) — say so plainly.
                        throw new Error(code ? message : "Could not reach the server to start your rejoin. Nothing was charged — please try again.")
                }
            }

            if (data?.kind === "paid") {
                setStep("activating")
            } else if (data?.kind === "payment_required" && data.clientSecret) {
                setClientSecret(data.clientSecret)
                setStep("pay")
            } else {
                throw new Error("Could not start your rejoin. Nothing was charged.")
            }
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Could not start your rejoin. Nothing was charged.")
        } finally {
            setLoading(false)
        }
    }

    // After paying: wait for the webhook to switch access on, then show it.
    const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
    useEffect(() => {
        if (step !== "activating" || !user) return
        let tries = 0
        const check = async () => {
            tries += 1
            const { data } = await supabase
                .from("user_subscriptions")
                .select("plan, status")
                .eq("user_id", user.id)
                .maybeSingle()
            if (data?.plan === "premium" && data.status === "active") {
                if (pollRef.current) clearInterval(pollRef.current)
                setStep("done")
                router.refresh()
            } else if (tries >= 15) {
                setSlow(true)
            }
        }
        check()
        pollRef.current = setInterval(check, 2000)
        return () => {
            if (pollRef.current) clearInterval(pollRef.current)
        }
    }, [step, user, supabase, router])

    const finish = () => {
        onClose()
        router.refresh()
    }

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle className="text-center font-display text-2xl tracking-wide">
                        {step === "done" ? "Welcome Back!" : step === "blocked" ? blocked?.title : "Rejoin the Book Club"}
                    </DialogTitle>
                    <DialogDescription className="text-center">
                        {step === "confirm" && "Pick up where you left off"}
                        {step === "pay" && "One payment of $3.99"}
                        {step === "activating" && "Payment received"}
                        {step === "done" && "Your membership is active again"}
                    </DialogDescription>
                </DialogHeader>

                <div className="py-4">
                    {step === "confirm" && (
                        <div className="space-y-5">
                            <ul className="space-y-2 text-sm text-muted-foreground">
                                <li className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> No new $49.99 enrollment fee — you've already paid it.</li>
                                <li className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> Nothing owed for the time you were away.</li>
                                <li className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> Same account, same library.</li>
                            </ul>
                            <div className="rounded-lg border border-border bg-secondary/10 p-5">
                                <div className="flex justify-between text-lg font-bold text-primary">
                                    <span>Total today</span>
                                    <span>$3.99</span>
                                </div>
                                <p className="mt-2 text-xs text-muted-foreground">
                                    Then $3.99 a month from today. Cancel anytime from your dashboard.
                                </p>
                            </div>
                        </div>
                    )}

                    {step === "pay" && clientSecret && (
                        <Elements stripe={stripePromise} options={{ clientSecret, appearance: { theme: "night" } }}>
                            <RejoinPaymentForm onPaid={() => setStep("activating")} />
                        </Elements>
                    )}

                    {step === "activating" && (
                        <div className="space-y-4 py-6 text-center">
                            <Loader2 className="mx-auto h-10 w-10 animate-spin text-primary" />
                            <p className="text-muted-foreground">
                                {slow
                                    ? "Your payment went through. Access can take a minute to switch on — you can close this and refresh shortly."
                                    : "Switching your membership back on…"}
                            </p>
                        </div>
                    )}

                    {step === "done" && (
                        <div className="space-y-4 py-6 text-center">
                            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-green-500/20 text-green-500">
                                <Check className="h-10 w-10" />
                            </div>
                            <p className="text-muted-foreground">Discussions and events are open to you again.</p>
                        </div>
                    )}

                    {step === "blocked" && blocked && (
                        <p className="py-4 text-center text-muted-foreground">{blocked.message}</p>
                    )}
                </div>

                <DialogFooter>
                    {step === "confirm" && (
                        <Button onClick={start} disabled={loading} className="w-full">
                            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RotateCcw className="mr-2 h-4 w-4" />}
                            Continue to payment
                        </Button>
                    )}
                    {step === "blocked" && blocked?.action && (
                        blocked.action.href ? (
                            <Button asChild className="w-full"><Link href={blocked.action.href}>{blocked.action.label}</Link></Button>
                        ) : (
                            <Button onClick={blocked.action.onClick} className="w-full">{blocked.action.label}</Button>
                        )
                    )}
                    {(step === "done" || (step === "activating" && slow) || (step === "blocked" && !blocked?.action)) && (
                        <Button onClick={finish} className="w-full">Close</Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

function RejoinPaymentForm({ onPaid }: { onPaid: () => void }) {
    const stripe = useStripe()
    const elements = useElements()
    const [loading, setLoading] = useState(false)

    const submit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!stripe || !elements || loading) return
        setLoading(true)
        const { error, paymentIntent } = await stripe.confirmPayment({
            elements,
            confirmParams: { return_url: `${window.location.origin}/book-club` },
            redirect: "if_required",
        })
        if (error) {
            // A declined card leaves the rejoin waiting; trying again reuses it.
            toast.error(error.message || "Payment failed")
        } else if (paymentIntent?.status === "succeeded" || paymentIntent?.status === "processing") {
            onPaid()
        }
        setLoading(false)
    }

    return (
        <form onSubmit={submit} className="space-y-6">
            <PaymentElement />
            <Button type="submit" className="w-full" disabled={!stripe || loading}>
                {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : "Pay $3.99 and rejoin"}
            </Button>
        </form>
    )
}
