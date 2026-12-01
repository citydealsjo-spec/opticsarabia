/**
 * Product reviews — pure helpers.
 *
 * Only verified buyers may review: a buyer is eligible for a product when
 * they own a DELIVERED order (per-shop order doc) whose items include the
 * product id. Eligibility is always re-checked server-side in
 * /api/reviews; these helpers are shared by the API and the tests.
 */

export const REVIEW_RATING_MIN = 1
export const REVIEW_RATING_MAX = 5
export const REVIEW_COMMENT_MIN = 10
export const REVIEW_COMMENT_MAX = 1000
export const REVIEW_NAME_MAX = 100

export type ReviewStatus = "published" | "hidden"

export type ReviewItemLike = { id?: unknown }
export type ReviewOrderLike = {
  status?: unknown
  items?: ReviewItemLike[]
}

/**
 * Returns the orderId of the first delivered order containing the product,
 * or null when the buyer is not eligible.
 */
export function hasDeliveredItemForProduct(
  orders: ReviewOrderLike[],
  productId: string,
): string | null {
  for (const order of orders) {
    if (order.status !== "delivered") continue
    const items = Array.isArray(order.items) ? order.items : []
    const match = items.some(
      (item) => item && typeof item === "object" && item.id === productId,
    )
    if (match) {
      return typeof (order as { id?: unknown }).id === "string"
        ? ((order as { id: string }).id as string)
        : "unknown"
    }
  }
  return null
}

export function isValidRating(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= REVIEW_RATING_MIN &&
    value <= REVIEW_RATING_MAX
  )
}

export function isValidComment(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.trim().length >= REVIEW_COMMENT_MIN &&
    value.trim().length <= REVIEW_COMMENT_MAX
  )
}

export function isValidBuyerName(value: unknown): value is string {
  return typeof value === "string" && value.trim().length >= 1 && value.trim().length <= REVIEW_NAME_MAX
}

/** Average rating rounded to 1 decimal + count. */
export function computeAggregate(ratings: number[]): { avg: number; count: number } {
  if (ratings.length === 0) return { avg: 0, count: 0 }
  const sum = ratings.reduce((s, r) => s + r, 0)
  return { avg: Math.round((sum / ratings.length) * 10) / 10, count: ratings.length }
}
