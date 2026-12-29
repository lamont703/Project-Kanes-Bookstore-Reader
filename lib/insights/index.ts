/**
 * Where Insights pages get their numbers.
 *
 * Every report starts as generated sample data (./sample.ts). Overview,
 * Traffic, Products and Customers are replaced with real numbers (./live.ts)
 * when tracking is switched on, the tracking tables exist and the viewer is an
 * admin. If reading them fails, the page falls back to sample data rather than
 * breaking, and says so with the "Sample data" banner.
 */

import "server-only"

import { liveReports, liveSectionsForViewer } from "./live"
import { sampleInsights } from "./sample"
import type { Insights, Period } from "./types"

export async function getInsights(period: Period): Promise<Insights> {
    const sample = sampleInsights(period)
    const live = await liveSectionsForViewer()
    if (!live.length) return sample
    try {
        const real = await liveReports(period.query, period)
        return { ...sample, ...real, liveSections: live }
    } catch (error) {
        console.error("[insights] live numbers failed, showing sample data:", error instanceof Error ? error.message : error)
        return sample
    }
}

/** The reports this viewer sees as real numbers; the layout's banner hides on those. */
export { liveSectionsForViewer } from "./live"

export * from "./types"
