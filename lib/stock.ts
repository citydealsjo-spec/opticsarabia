/**
 * Stock intelligence — pure helpers.
 *
 * Vendors set an optional per-product `lowStockThreshold` (default 5): the
 * vendor dashboard badges products at/below it, the storefront shows an
 * "only N left" nudge, and the checkout transaction notifies the vendor the
 * first time a sale crosses the threshold (a restock resets it).
 */

export const DEFAULT_LOW_STOCK_THRESHOLD = 5
export const LOW_STOCK_THRESHOLD_MAX = 1000

export type StockState = "out" | "low" | "ok" | "unmanaged"

/** Normalize a stored/raw threshold into a safe integer (0…1000). */
export function normalizeLowStockThreshold(raw: unknown): number {
  const value = typeof raw === "number" ? raw : Number.NaN
  if (!Number.isFinite(value)) return DEFAULT_LOW_STOCK_THRESHOLD
  const int = Math.trunc(value)
  if (int < 0) return 0
  if (int > LOW_STOCK_THRESHOLD_MAX) return LOW_STOCK_THRESHOLD_MAX
  return int
}

/**
 * Stock state for display.
 *  - `stock` is the live count; `null` means platform-managed (no cap shown).
 *  - `low` when 0 < stock <= threshold (threshold 0 disables the warning).
 */
export function stockState(stock: number | null | undefined, threshold: number): StockState {
  if (stock === null || stock === undefined) return "unmanaged"
  const safeStock = Math.trunc(stock)
  const safeThreshold = normalizeLowStockThreshold(threshold)
  if (safeStock <= 0) return "out"
  if (safeThreshold > 0 && safeStock <= safeThreshold) return "low"
  return "ok"
}

/** True when a sale moves stock from "above" to "at/below" the threshold
 *  (or to zero with the threshold disabled) — i.e. the first crossing,
 *  so a shop isn't re-alerted on every order while already low. */
export function crossedThreshold(before: number, after: number, threshold: number): boolean {
  const t = normalizeLowStockThreshold(threshold)
  if (after > before) return false // restock, not a sale
  if (after <= 0) return before > 0
  if (t <= 0) return false // warnings disabled
  return before > t && after <= t
}

/** One product's alert payload as computed inside the checkout transaction. */
export type StockAlert = {
  vendorId: string
  productName: string
  remaining: number
}
