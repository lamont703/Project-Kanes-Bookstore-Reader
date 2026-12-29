"use client"

import { openConsentSettings } from "@/lib/consent"

/** Footer link that reopens the cookie consent settings. */
export function CookieSettingsLink({ className }: { className?: string }) {
    return (
        <button type="button" onClick={openConsentSettings} className={className}>
            Cookie settings
        </button>
    )
}
