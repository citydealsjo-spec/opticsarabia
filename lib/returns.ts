/**
 * Returns & cancellations (RMA) domain logic.
 *
 * Pure state machine + policy checks, shared by the account page (customers
 * open requests), the vendor/admin queues (approve/reject/refund) and the
 * /api/returns/[id] route which performs the authorized transitions.
 */

export const RETURN_STATUSES = [
  "requested",
  "approved",
  "rejected",
  "refunded",
  "cancelled",
] as const
export type ReturnStatus = (typeof RETURN_STATUSES)[number]

export const RETURN_TYPES = ["return", "cancellation"] as const
export type ReturnType = (typeof RETURN_TYPES)[number]

/** Days after delivery during which a customer may request a return. */
export const DEFAULT_RETURN_WINDOW_DAYS = 14

export function returnWindowDaysFromEnv(env: string | undefined): number {
  const parsed = Number.parseInt(env ?? "", 10)
  if (!Number.isFinite(parsed) || parsed < 1) return DEFAULT_RETURN_WINDOW_DAYS
  if (parsed > 90) return 90
  return parsed
}

/** Allowed status transitions. */
export const RETURN_TRANSITIONS: Record<ReturnStatus, readonly ReturnStatus[]> = {
  requested: ["approved", "rejected", "cancelled"],
  approved: ["refunded", "rejected"],
  rejected: [],
  refunded: [],
  cancelled: [],
}

export function canTransitionReturn(from: ReturnStatus, to: ReturnStatus): boolean {
  return RETURN_TRANSITIONS[from]?.includes(to) ?? false
}

// ---------------------------------------------------------------------------
// Order policy
// ---------------------------------------------------------------------------

export type OrderItemLike = { id: string; name: string; price: number; quantity: number }

export type OrderLike = {
  status: string
  total: number
  items: OrderItemLike[]
  paymentMethod?: string
  refundedAmount?: number
  /** epoch ms — Firestore timestamps are converted by the caller */
  updatedAtMs?: number
  deliveredAtMs?: number
}

/** An order can be cancelled before it is handed over (pending/confirmed). */
export function canCancelOrder(order: OrderLike): boolean {
  return order.status === "pending" || order.status === "confirmed"
}

/** A delivered order can be returned inside the policy window. */
export function canReturnOrder(
  order: OrderLike,
  now = Date.now(),
  windowDays = DEFAULT_RETURN_WINDOW_DAYS,
): boolean {
  if (order.status !== "delivered") return false
  const deliveredAt = order.deliveredAtMs ?? order.updatedAtMs
  if (!deliveredAt) return false
  return now - deliveredAt <= windowDays * 24 * 60 * 60 * 1000
}

/** Remaining refundable amount on an order. */
export function orderRefundableTotal(order: OrderLike): number {
  const refunded = Math.max(0, order.refundedAmount ?? 0)
  return Math.max(0, Math.round((order.total - refunded) * 1000) / 1000)
}

/**
 * Refund amount for a request: full order when no item ids are selected,
 * otherwise the sum of the selected line items.
 */
export function computeRefundAmount(order: OrderLike, itemIds?: string[]): number {
  if (!itemIds || itemIds.length === 0) return orderRefundableTotal(order)
  const selected = new Set(itemIds)
  const amount = order.items
    .filter((item) => selected.has(item.id))
    .reduce((sum, item) => sum + item.price * item.quantity, 0)
  const capped = Math.min(Math.round(amount * 1000) / 1000, orderRefundableTotal(order))
  return Math.max(0, capped)
}

/** Whether the refund covers everything that is left on the order. */
export function isFullRefund(order: OrderLike, refundAmount: number): boolean {
  return refundAmount + 1e-9 >= orderRefundableTotal(order)
}

// ---------------------------------------------------------------------------
// Request shape validation (used by the API route and mirrored in rules)
// ---------------------------------------------------------------------------

export type ReturnRequestDraft = {
  orderId: string
  type: ReturnType
  reason: string
  itemIds?: string[]
}

export function validateReturnDraft(draft: ReturnRequestDraft): { ok: true } | { ok: false; error: string } {
  if (!draft.orderId || draft.orderId.length > 128) return { ok: false, error: "invalid_order" }
  if (!RETURN_TYPES.includes(draft.type)) return { ok: false, error: "invalid_type" }
  const reason = draft.reason.trim()
  if (reason.length < 5 || reason.length > 1000) return { ok: false, error: "invalid_reason" }
  if (draft.itemIds && (draft.itemIds.length < 1 || draft.itemIds.length > 100)) {
    return { ok: false, error: "invalid_items" }
  }
  return { ok: true }
}

/** Human-readable status labels (bilingual) for UI badges. */
export const RETURN_STATUS_LABELS: Record<ReturnStatus, { ar: string; en: string }> = {
  requested: { ar: "قيد المراجعة", en: "Requested" },
  approved: { ar: "تمت الموافقة", en: "Approved" },
  rejected: { ar: "مرفوض", en: "Rejected" },
  refunded: { ar: "تم الاسترداد", en: "Refunded" },
  cancelled: { ar: "ملغي", en: "Cancelled" },
}

export const RETURN_TYPE_LABELS: Record<ReturnType, { ar: string; en: string }> = {
  return: { ar: "إرجاع", en: "Return" },
  cancellation: { ar: "إلغاء", en: "Cancellation" },
}
