import type React from "react"
import type { Metadata } from "next"
import { Geist, Geist_Mono, Bebas_Neue, Montserrat } from "next/font/google"
import { ConsentedAnalytics } from "@/components/consent/consented-analytics"
import { CookieBanner } from "@/components/consent/cookie-banner"
import { AnalyticsProvider } from "@/components/analytics/analytics-provider"
import { Suspense } from "react"
import "./globals.css"

const _geist = Geist({ subsets: ["latin"] })
const _geistMono = Geist_Mono({ subsets: ["latin"] })
const _bebasNeue = Bebas_Neue({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-display",
})
const _montserrat = Montserrat({
  subsets: ["latin"],
  variable: "--font-hero",
  weight: ["800", "900"],
})

export const metadata: Metadata = {
  title: "Kane's Komets Book Club - The Funkiest Bookstore in the Universe",
  description: "Discover Komet reads and join our book club. Read, collect, and explore books from across the galaxy.",
  generator: "v0.app",
  icons: {
    icon: "/kanes-komets-icon.png",
    apple: "/kanes-komets-icon.png",
  },
}

import { Providers } from "@/components/providers"

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`font-sans antialiased ${_bebasNeue.variable} ${_montserrat.variable}`} suppressHydrationWarning>
        <Providers>
          {children}
        </Providers>
        {/* Opt-in: analytics loads only after the visitor agrees (lib/consent.ts). */}
        <CookieBanner />
        <ConsentedAnalytics />
        {/* First-party tracking: off until switched on, then opt-in (lib/analytics/config.ts). */}
        <Suspense fallback={null}>
          <AnalyticsProvider />
        </Suspense>
      </body>
    </html>
  )
}
