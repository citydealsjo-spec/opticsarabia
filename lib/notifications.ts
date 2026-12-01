/**
 * In-app notification center — pure helpers.
 *
 * A notification document is small and fully bilingual at rest:
 *
 *   notifications/{id}: {
 *     userId, type, titleAr, titleEn, bodyAr?, bodyEn?,
 *     orderId?, senderId?, read: false, createdAt
 *   }
 *
 * Writes happen from two places:
 *  - server (Admin SDK, bypasses rules): a new order notifies each vendor;
 *    an order being placed notifies the buyer; a return decision notifies
 *    the buyer.
 *  - dashboards (client SDK, rules-guarded): an admin/vendor status change
 *    notifies the buyer of that order (rules verify the sender owns the
 *    order or is an admin).
 *
 * Buyers/vendors read only their own notifications (userId == auth.uid).
 */

export const NOTIFICATION_TYPES = [
  "order_status",
  "new_order",
  "order_placed",
  "return_decision",
  "low_stock",
] as const
export type NotificationType = (typeof NOTIFICATION_TYPES)[number]

/** Newest notifications kept per user (query limit everywhere). */
export const NOTIFICATION_LIMIT = 20

/** Canonical order statuses with bilingual display names (keep in sync with rules). */
export const ORDER_STATUS_LABELS: Record<string, { ar: string; en: string }> = {
  pending: { ar: "بانتظار التأكيد", en: "Pending" },
  pending_payment: { ar: "بانتظار الدفع", en: "Awaiting payment" },
  confirmed: { ar: "مؤكَّد", en: "Confirmed" },
  shipped: { ar: "تم الشحن", en: "Shipped" },
  out_for_delivery: { ar: "قيد التوصيل", en: "Out for delivery" },
  delivered: { ar: "تم التسليم", en: "Delivered" },
  cancelled: { ar: "ملغى", en: "Cancelled" },
}

export const RETURN_STATUS_LABELS: Record<string, { ar: string; en: string }> = {
  requested: { ar: "بانتظار المراجعة", en: "Awaiting review" },
  approved: { ar: "مقبول", en: "Approved" },
  rejected: { ar: "مرفوض", en: "Rejected" },
  refunded: { ar: "تم الاسترداد", en: "Refunded" },
  cancelled: { ar: "ملغى", en: "Cancelled" },
}

/** Shape of a notification as rendered by the client (Firestore doc + id). */
export type AppNotification = {
  id: string
  userId: string
  type: NotificationType
  titleAr: string
  titleEn: string
  bodyAr?: string
  bodyEn?: string
  orderId?: string
  read: boolean
  createdAt: { seconds: number; nanoseconds: number } | null
}

/** Firestore payload (no id — the server assigns it). */
export type NotificationDoc = Omit<AppNotification, "id" | "createdAt"> & {
  /** Who caused the notification (the shop/admin writing it). */
  senderId?: string
}

function money(amount: number): string {
  return `${amount.toFixed(2)} JOD`
}

/**
 * Buyer notification: the status of their order changed (shipped, …).
 * `status` is validated against the canonical list; unknown values still
 * notify, with a generic label.
 */
export function buildOrderStatusNotification(opts: {
  buyerId: string
  orderId: string
  status: string
  senderId: string
}): NotificationDoc {
  const label = ORDER_STATUS_LABELS[opts.status]
  const statusAr = label?.ar ?? opts.status
  const statusEn = label?.en ?? opts.status
  return {
    userId: opts.buyerId,
    type: "order_status",
    titleAr: `تحديث على طلبك: ${statusAr}`,
    titleEn: `Your order is now: ${statusEn}`,
    bodyAr: `طلبك رقم ${opts.orderId.slice(0, 8)} أصبح بحالة «${statusAr}».`,
    bodyEn: `Order ${opts.orderId.slice(0, 8)} is now “${statusEn}”.`,
    orderId: opts.orderId,
    senderId: opts.senderId,
    read: false,
  }
}

/** Vendor notification: a customer just placed an order in their shop. */
export function buildNewOrderNotification(opts: {
  vendorId: string
  orderId: string
  itemCount: number
  total: number
}): NotificationDoc {
  return {
    userId: opts.vendorId,
    type: "new_order",
    titleAr: "طلب جديد في متجرك",
    titleEn: "New order received",
    bodyAr: `طلب جديد بقيمة ${money(opts.total)} (${opts.itemCount} عنصر) — افتح لوحة التحكم للتفاصيل.`,
    bodyEn: `A new ${money(opts.total)} order (${opts.itemCount} item(s)) — open your dashboard for details.`,
    orderId: opts.orderId,
    read: false,
  }
}

/** Buyer notification: their order was placed successfully. */
export function buildOrderPlacedNotification(opts: {
  buyerId: string
  orderId: string
  itemCount: number
  total: number
}): NotificationDoc {
  return {
    userId: opts.buyerId,
    type: "order_placed",
    titleAr: "تم استلام طلبك",
    titleEn: "Your order was placed",
    bodyAr: `استلمنا طلبك بقيمة ${money(opts.total)} (${opts.itemCount} عنصر) وسيتواصل معك البائع لتأكيد التوصيل.`,
    bodyEn: `We received your ${money(opts.total)} order (${opts.itemCount} item(s)) — the seller will contact you to arrange delivery.`,
    orderId: opts.orderId,
    read: false,
  }
}

/** Buyer notification: their return/cancellation request was decided. */
export function buildReturnDecisionNotification(opts: {
  buyerId: string
  orderId: string
  status: string
  refundAmount?: number
}): NotificationDoc {
  const label = RETURN_STATUS_LABELS[opts.status] ?? { ar: opts.status, en: opts.status }
  const refundAr =
    typeof opts.refundAmount === "number" ? ` — سيُسترد ${money(opts.refundAmount)}` : ""
  const refundEn =
    typeof opts.refundAmount === "number" ? ` — ${money(opts.refundAmount)} will be refunded.` : ""
  return {
    userId: opts.buyerId,
    type: "return_decision",
    titleAr: `طلب الإرجاع أصبح: ${label.ar}`,
    titleEn: `Your return request is now: ${label.en}`,
    bodyAr: `طلب الإرجاع للطلب رقم ${opts.orderId.slice(0, 8)} أصبح بحالة «${label.ar}»${refundAr}.`,
    bodyEn: `The return request for order ${opts.orderId.slice(0, 8)} is now “${label.en}”${refundEn}`,
    orderId: opts.orderId,
    read: false,
  }
}

/** Vendor notification: one of their products is running low on stock
 *  (written by the server from the checkout transaction). */
export function buildLowStockNotification(opts: {
  vendorId: string
  productName: string
  remaining: number
}): NotificationDoc {
  return {
    userId: opts.vendorId,
    type: "low_stock",
    titleAr: "مخزون منخفض",
    titleEn: "Low stock alert",
    bodyAr: `«${opts.productName.slice(0, 80)}» شارف على النفاد — بقي ${opts.remaining} فقط في المخزون. أعد التزوّد من لوحة التحكم.`,
    bodyEn: `“${opts.productName.slice(0, 80)}” is running low — only ${opts.remaining} left. Restock it from your dashboard.`,
    read: false,
  }
}

/** Unread count for a loaded notification list. */
export function unreadCount(items: Array<{ read: boolean }>): number {
  return items.reduce((count, item) => (item.read ? count : count + 1), 0)
}

/** Guard used before writing client-side notifications (skip guests). */
export function isNotifiableUser(userId: string | undefined | null): boolean {
  return typeof userId === "string" && userId.length > 0 && userId !== "guest"
}
