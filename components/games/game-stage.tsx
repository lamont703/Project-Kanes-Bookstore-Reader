"use client"

/**
 * Full-screen play on phones and tablets.
 *
 * When a game starts, it calls stage.enter(): the game is lifted out of the
 * page into a fixed layer that covers the whole screen, the page behind stops
 * scrolling, and on browsers that allow it (Android Chrome) the browser's own
 * bars are hidden too. iPhone Safari does not let a page go truly full screen,
 * so there the layer simply covers the page.
 *
 * Leaving: the Exit button, the phone's Back button or back-swipe, or leaving
 * the browser's full screen. Each returns to the normal page with the game
 * paused (the game's onLeave), rather than leaving the page.
 *
 * Desktops with a mouse are left alone: they have no scroll-while-playing
 * problem and the page around the game is useful there.
 *
 * The wrapper element is the same in both modes and only its classes change,
 * so the game is never remounted and keeps its state and canvas.
 */

import * as React from "react"
import { ArrowLeft } from "lucide-react"

import { cn } from "@/lib/utils"

/** Touch screens, and any narrow window (so it can be checked on a desktop too). */
const IMMERSIVE_QUERY = "(pointer: coarse), (max-width: 767px)"

export interface GameStageHandle {
    immersive: boolean
    /** Call from a click or key handler, so the browser allows full screen. */
    enter: () => void
    /** Leave full screen and go back to the page. */
    exit: () => void
}

export function useGameStage({ onLeave }: { onLeave?: () => void } = {}): GameStageHandle {
    const [immersive, setImmersive] = React.useState(false)
    const onRef = React.useRef(false)
    const pushedRef = React.useRef(false)
    const onLeaveRef = React.useRef(onLeave)
    onLeaveRef.current = onLeave

    // Back to the page. Undoes whichever of history entry / full screen we made.
    const leave = React.useCallback((how: "button" | "back" | "fullscreen") => {
        if (!onRef.current) return
        onRef.current = false
        setImmersive(false)
        onLeaveRef.current?.()
        if (document.fullscreenElement && how !== "fullscreen") document.exitFullscreen?.().catch(() => {})
        if (pushedRef.current) {
            pushedRef.current = false
            // The Back press already removed our entry; otherwise remove it.
            if (how !== "back") window.history.back()
        }
    }, [])

    const enter = React.useCallback(() => {
        if (onRef.current || !window.matchMedia(IMMERSIVE_QUERY).matches) return
        onRef.current = true
        setImmersive(true)
        // An extra history entry, so the phone's Back leaves full screen
        // instead of leaving the game page.
        window.history.pushState(window.history.state, "")
        pushedRef.current = true
        const root = document.documentElement
        if (root.requestFullscreen && !document.fullscreenElement) {
            root.requestFullscreen({ navigationUI: "hide" }).catch(() => {})
        }
    }, [])

    const exit = React.useCallback(() => leave("button"), [leave])

    React.useEffect(() => {
        const onPop = () => leave("back")
        const onFullscreen = () => {
            if (!document.fullscreenElement) leave("fullscreen")
        }
        window.addEventListener("popstate", onPop)
        document.addEventListener("fullscreenchange", onFullscreen)
        return () => {
            window.removeEventListener("popstate", onPop)
            document.removeEventListener("fullscreenchange", onFullscreen)
        }
    }, [leave])

    // Freeze the page behind the game while it covers the screen.
    React.useEffect(() => {
        if (!immersive) return
        const html = document.documentElement
        const body = document.body
        const saved = [html.style.overflow, body.style.overflow, html.style.overscrollBehavior, body.style.overscrollBehavior]
        html.style.overflow = "hidden"
        body.style.overflow = "hidden"
        html.style.overscrollBehavior = "none"
        body.style.overscrollBehavior = "none"
        return () => {
            ;[html.style.overflow, body.style.overflow, html.style.overscrollBehavior, body.style.overscrollBehavior] = saved
        }
    }, [immersive])

    // Leaving the page by a link while immersed: drop full screen with it.
    React.useEffect(
        () => () => {
            if (onRef.current && document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
        },
        [],
    )

    return { immersive, enter, exit }
}

export function GameStage({
    stage,
    title,
    background,
    scroll = false,
    children,
}: {
    stage: GameStageHandle
    title: string
    /** The game's backdrop when it covers the screen. */
    background: string
    /** Let the game scroll if it is taller than the screen (Solitaire's long columns). */
    scroll?: boolean
    children: React.ReactNode
}) {
    const on = stage.immersive
    return (
        <div
            className={cn(on && "fixed inset-0 z-[90] flex flex-col overflow-hidden overscroll-none", on && !scroll && "touch-none")}
            style={on ? { height: "100dvh", background } : undefined}
            role={on ? "dialog" : undefined}
            aria-modal={on || undefined}
            aria-label={on ? title : undefined}
        >
            {on && (
                <div
                    className="flex shrink-0 items-center justify-between gap-3 px-3 pb-1"
                    style={{ paddingTop: "max(env(safe-area-inset-top), 8px)" }}
                >
                    <button
                        type="button"
                        onClick={stage.exit}
                        className="flex items-center gap-1.5 rounded-full border border-white/25 bg-black/60 px-3 py-1.5 font-sans text-sm font-medium text-white backdrop-blur active:bg-white/20"
                    >
                        <ArrowLeft className="size-4" aria-hidden="true" />
                        Exit
                    </button>
                    <span className="truncate font-sans text-xs text-white/60">{title}</span>
                </div>
            )}
            <div
                className={cn(
                    on && "flex min-h-0 flex-1 flex-col items-center px-3",
                    on && (scroll ? "overflow-y-auto overscroll-contain" : "justify-center overflow-hidden"),
                )}
                style={on ? { paddingBottom: "max(env(safe-area-inset-bottom), 8px)" } : undefined}
            >
                <div className={cn(on && "w-full")}>{children}</div>
            </div>
        </div>
    )
}
