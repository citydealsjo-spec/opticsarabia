/**
 * Discount coupons — pure validation and math.
 *
 * A coupon lives in Firestore at `coupons/{CODE}` and is written ONLY by the
 * platform admin (via /api/admin/coupons). Checkout and the preview endpoint
 * read it with the Admin SDK, bypassing security rules, so clients never get
 * direct document access.
 *
 * Money model: the PLATFORM absorbs the discount. A vendor's order gross is
 * untouched, so the commission ledger keeps working unchanged — each shop
 * order simply records its proportional `discount` next to its `subtotal`.
 */

export type CouponType = "percent" | "fixed"

export type CouponDoc = {
  code: string
  type: CouponType
  /** percent: 0-100 (%). fixed: JOD amount. */
  value: number
  /** minimum cart subtotal in JOD to unlock the coupon */
  minSubtotal?: number
  /** cap for percent coupons, in JOD */
  maxDiscount?: number
  /** epoch ms after which the coupon stops working */
  expiresAtMs?: number
  /** maximum number of successful checkouts using this coupon */
  usageLimit?: number
  usedCount?: number
  active?: boolean
  note?: string
}

export type CouponRejection =
  | "invalid"
  | "inactive"
  | "expired"
  | "min_subtotal"
  | "usage_limit"
  | "empty_cart"

/** Uppercase, trimmed, single-spaced coupon code. */
export function normalizeCouponCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, " ").slice(0, 40)
}

/** Round to JOD fils (2 decimals, half away from zero). */
export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

/** Discount in JOD for a given subtotal — never more than the subtotal. */
export function computeDiscount(doc: CouponDoc, subtotal: number): number {
  if (!Number.isFinite(subtotal) || subtotal <= 0) return 0
  let discount =
    doc.type === "percent" ? (subtotal * clampPercent(doc.value)) / 100 : doc.value
  if (doc.type === "percent" && Number.isFinite(doc.maxDiscount) && doc.maxDiscount! > 0) {
    discount = Math.min(discount, doc.maxDiscount!)
  }
  discount = round2(discount)
  return Math.max(0, Math.min(discount, round2(subtotal)))
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, value))
}

/**
 * Full validation against a cart subtotal. `usedCount`/`usageLimit` come from
 * the document the transaction just read, so concurrent checkouts stay honest.
 */
export function validateCoupon(
  doc: CouponDoc | null | undefined,
  subtotal: number,
  nowMs: number,
): { ok: true; discount: number } | { ok: false; reason: CouponRejection } {
  if (!doc || typeof doc.code !== "string" || !doc.code) return { ok: false, reason: "invalid" }
  if (subtotal <= 0) return { ok: false, reason: "empty_cart" }
  if (doc.active === false) return { ok: false, reason: "inactive" }
  if (doc.expiresAtMs !== undefined && nowMs > doc.expiresAtMs) {
    return { ok: false, reason: "expired" }
  }
  if (
    doc.usageLimit !== undefined &&
    Number.isFinite(doc.usageLimit) &&
    (doc.usedCount ?? 0) >= doc.usageLimit!
  ) {
    return { ok: false, reason: "usage_limit" }
  }
  if (Number.isFinite(doc.minSubtotal) && doc.minSubtotal! > 0 && subtotal < doc.minSubtotal!) {
    return { ok: false, reason: "min_subtotal" }
  }
  return { ok: true, discount: computeDiscount(doc, subtotal) }
}

/**
 * Split a cart-wide discount proportionally across shop orders, rounding each
 * share to fils and pushing the rounding remainder onto the largest order so
 * the shares always sum to the total discount.
 */
export function splitDiscountByOrders(
  totalDiscount: number,
  orderTotals: number[],
): number[] {
  const n = orderTotals.length
  if (n === 0) return []
  const cartTotal = round2(orderTotals.reduce((s, t) => s + t, 0))
  const discount = Math.max(0, round2(totalDiscount))
  if (cartTotal <= 0) return orderTotals.map(() => 0)

  const shares = orderTotals.map((t) => round2((discount * t) / cartTotal))
  // Clamp: a share can never exceed its own order total.
  const clamped = shares.map((s, i) => Math.min(s, round2(orderTotals[i])))

  const drift = round2(discount - clamped.reduce((s, d) => s + d, 0))
  if (drift !== 0) {
    // Adjust the largest order by the drift (it has the most headroom).
    let largest = 0
    for (let i = 1; i < n; i++) {
      if (round2(orderTotals[i]) > round2(orderTotals[largest])) largest = i
    }
    const next = round2(clamped[largest] + drift)
    if (next >= 0 && next <= round2(orderTotals[largest])) clamped[largest] = next
  }
  return clamped
}
