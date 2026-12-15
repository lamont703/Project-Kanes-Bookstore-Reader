/**
 * Chart colours for Insights.
 *
 * The admin is dark (cards are ~#0a0a0a), so these are the dark-surface steps
 * of the data-viz reference palette, checked with its validator against
 * #0a0a0a on 2026-12-14:
 *   SERIES (all pairs): every check passes; worst colour-blind separation
 *     ΔE 12.8, normal vision ΔE 19.4, all ≥ 3:1 contrast.
 *   ORDINAL (funnel stages): monotone light → dark, single hue, darkest step
 *     2.82:1 against the surface.
 * Keep the order. If a chart ever needs a fourth series, fold the rest into
 * "Other" rather than adding a colour — the fourth slot (yellow) fails next to
 * orange for colour-blind readers.
 */

/** Categorical, in this fixed order. Colour follows the thing, never its rank. */
export const SERIES = ["#338ced", "#e76624", "#00a888"] as const

/** Ordered stages (funnels), lightest first. */
export const ORDINAL = ["#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac"] as const

/** Good and bad. Always shown with an arrow or words, never colour alone. */
export const STATUS = { good: "#0aac23", critical: "#dc3c3d" } as const

/** Context marks (sparklines) that should sit back. */
export const DEEMPHASIS = "#6b6b6b"

/** Hairline grid and axis lines: one step off the surface. */
export const GRID = "#262626"

/** Axis tick text. */
export const AXIS_TEXT = "#9c9c9c"

export const SURFACE = "#0a0a0a"
