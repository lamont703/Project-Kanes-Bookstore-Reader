/**
 * Where Insights pages get their numbers.
 *
 * Today: generated sample data (./sample.ts), flagged with isSample so every
 * page shows a "Sample data" banner. When the analytics tables from
 * docs/first-party-analytics-plan.md exist, this is the one function that
 * changes — it will query them (admin-only, server-side) and return the same
 * Insights shape, with isSample false.
 */

import "server-only"

import { sampleInsights } from "./sample"
import type { Insights, Period } from "./types"

export async function getInsights(period: Period): Promise<Insights> {
    return sampleInsights(period)
}

export * from "./types"

/** False once getInsights reads tracked data. Drives the "Sample data" banner. */
export const USING_SAMPLE_DATA = true
