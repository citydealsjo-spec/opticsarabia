/**
 * Server-side payment settlement logic, shared by:
 *  - app/api/payments/webhook/route.ts  (Tap server-to-server callback)
 *  - app/payment/result/page.tsx        (customer landing page — catches the
 *    case where the webhook is slow/lost by re-checking the charge)
 *
 * Everything runs inside Firestore transactions so webhook retries and the
 * landing page can race safely (idempotent).
 */

import { FieldValue, type Firestore } from "firebase-admin/firestore"
import type { PaymentGateway } from "./types"
import { STATIC_SHOP_ID } from "../checkout-schema"
import { clampCommissionRate, commissionRateFromEnv, entriesForOrder } from "../ledger"
import { buyerOrderEmail, vendorOrderEmail, sendEmail } from "../email"
import {
  buildNewOrderNotification,
  buildOrderPlacedNotification,
  buildLowStockNotification,
  isNotifiableUser,
} from "../notifications"
import { writeNotifications } from "../notifications-server"
import type { StockAlert } from "../stock"

type OrderDoc = {
  cartGroupId: string
  shopId: string
  buyerId?: string
  buyerName?: string
  buyerEmail?: string
  buyerAddress?: string
  items: Array<{ id: string; name: string; price: number; quantity: number }>
  total: number
  status: string
  paymentMethod?: string
  paymentStatus?: string
}

/** Apply a captured charge: confirm orders + credit vendors (idempotent). */
export async function confirmCartPayment(
  db: Firestore,
  gateway: PaymentGateway,
  cartGroupId: string,
  chargeId: string,
): Promise<{ applied: boolean }> {
  const paymentSnap = await db.doc(`payments/${cartGroupId}`).get()
  if (paymentSnap.exists && paymentSnap.data()?.status === "paid") return { applied: false }

  // Low-stock alerts computed at checkout — they only fire now that the
  // charge has actually captured (a failed charge restocks the products).
  const pendingStockAlerts = Array.isArray(paymentSnap.data()?.stockAlerts)
    ? (paymentSnap.data()!.stockAlerts as StockAlert[])
    : []

  // Re-verify with the gateway — the webhook payload alone is not enough.
  const charge = await gateway.getCharge(chargeId)
  if (charge.status !== "captured") return { applied: false }
  if (charge.reference && charge.reference !== cartGroupId) {
    console.error(`[payments] Reference mismatch for ${chargeId}: ${charge.reference} != ${cartGroupId}`)
    return { applied: false }
  }

  const ordersSnap = await db.collection("orders").where("cartGroupId", "==", cartGroupId).get()
  const orders = ordersSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as OrderDoc),
  }))
  if (orders.length === 0) return { applied: false }

  const defaultCommission = commissionRateFromEnv(process.env.DEFAULT_COMMISSION_RATE)
  const vendorIds = [...new Set(orders.map((o) => o.shopId).filter((id) => id !== STATIC_SHOP_ID))]

  await db.runTransaction(async (tx) => {
    // Re-read inside the transaction so retries stay idempotent.
    const paymentRef = db.doc(`payments/${cartGroupId}`)
    const freshPayment = await tx.get(paymentRef)
    if (freshPayment.exists && freshPayment.data()?.status === "paid") return

    const userSnaps = await tx.getAll(...vendorIds.map((id) => db.doc(`users/${id}`)))
    const commissionByShop = new Map<string, number>()
    userSnaps.forEach((snap, index) => {
      const rate = snap.exists ? snap.data()?.commissionRate : undefined
      commissionByShop.set(vendorIds[index], clampCommissionRate(rate, defaultCommission))
    })

    for (const order of orders) {
      const orderRef = db.doc(`orders/${order.id}`)
      const fresh = await tx.get(orderRef)
      if (!fresh.exists) continue
      const data = fresh.data() as OrderDoc
      if (data.status !== "pending_payment") continue

      tx.update(orderRef, {
        status: "confirmed",
        paymentStatus: "paid",
        paidAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      })

      if (order.shopId !== STATIC_SHOP_ID) {
        const commissionRate = commissionByShop.get(order.shopId) ?? defaultCommission
        const { entries } = entriesForOrder({ total: order.total }, commissionRate, "card")
        for (const entry of entries) {
          tx.set(db.collection("ledger_entries").doc(), {
            ...entry,
            vendorId: order.shopId,
            orderId: order.id,
            cartGroupId,
            createdAt: FieldValue.serverTimestamp(),
          })
        }
      }
    }

    tx.update(paymentRef, {
      status: "paid",
      chargeId,
      capturedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    })
  })

  // Emails (best effort, after commit)
  const buyerEmail = orders.find((o) => o.buyerEmail)?.buyerEmail
  if (buyerEmail) {
    void sendEmail({
      to: buyerEmail,
      subject: "Payment received — your NazaratJO order is confirmed",
      html: buyerOrderEmail({
        buyerName: orders[0].buyerName ?? "Customer",
        cartGroupId,
        totalAmount: orders.reduce((sum, o) => sum + o.total, 0),
        address: orders[0].buyerAddress ?? "",
        paymentMethod: "card",
      }),
    }).catch((err) => console.error("[payments] Buyer email failed:", err))
  }
  await Promise.all(
    orders
      .filter((o) => o.shopId !== STATIC_SHOP_ID)
      .map(async (order) => {
        try {
          const snap = await db.doc(`users/${order.shopId}`).get()
          const email = snap.data()?.email
          if (typeof email !== "string") return
          void sendEmail({
            to: email,
            subject: `New Paid Order - ${cartGroupId}`,
            html: vendorOrderEmail({
              buyerName: order.buyerName ?? "Customer",
              cartGroupId,
              total: order.total,
              itemCount: order.items.length,
              paymentMethod: "card",
            }),
          })
        } catch {
          /* best effort */
        }
      }),
  )

  console.info(`[payments] Cart ${cartGroupId} confirmed (charge ${chargeId})`)

  // ---- In-app notifications (best effort, only on first confirmation) ----
  const buyerId = orders.find((o) => isNotifiableUser(o.buyerId))?.buyerId
  await writeNotifications(db, [
    ...orders
      .filter((o) => o.shopId !== STATIC_SHOP_ID)
      .map((order) =>
        buildNewOrderNotification({
          vendorId: order.shopId,
          orderId: order.id,
          itemCount: order.items.length,
          total: order.total,
        }),
      ),
    ...(buyerId
      ? orders.map((order) =>
          buildOrderPlacedNotification({
            buyerId,
            orderId: order.id,
            itemCount: order.items.length,
            total: order.total,
          }),
        )
      : []),
    // Deferred low-stock alerts (only on a captured charge).
    ...pendingStockAlerts.map((alert) =>
      buildLowStockNotification({
        vendorId: alert.vendorId,
        productName: alert.productName,
        remaining: alert.remaining,
      }),
    ),
  ])

  return { applied: true }
}

/** Apply a failed/cancelled charge: restock + cancel orders (idempotent). */
export async function failCartPayment(
  db: Firestore,
  cartGroupId: string,
  reason: string,
): Promise<{ applied: boolean }> {
  const ordersSnap = await db.collection("orders").where("cartGroupId", "==", cartGroupId).get()
  const orders = ordersSnap.docs.map((d) => ({ id: d.id, ...(d.data() as OrderDoc) }))
  if (orders.length === 0) return { applied: false }

  await db.runTransaction(async (tx) => {
    for (const order of orders) {
      const orderRef = db.doc(`orders/${order.id}`)
      const fresh = await tx.get(orderRef)
      if (!fresh.exists) continue
      const data = fresh.data() as OrderDoc
      if (data.status !== "pending_payment") continue

      tx.update(orderRef, {
        status: "cancelled",
        paymentStatus: "failed",
        paymentFailureReason: reason.slice(0, 200),
        updatedAt: FieldValue.serverTimestamp(),
      })

      // Restock vendor products (the platform catalog has no live stock).
      if (order.shopId !== STATIC_SHOP_ID) {
        for (const line of order.items) {
          tx.update(db.doc(`products/${line.id}`), {
            stock: FieldValue.increment(line.quantity),
            updatedAt: FieldValue.serverTimestamp(),
          })
        }
      }
    }

    tx.update(db.doc(`payments/${cartGroupId}`), {
      status: "failed",
      failureReason: reason.slice(0, 200),
      updatedAt: FieldValue.serverTimestamp(),
    })
  })

  console.info(`[payments] Cart ${cartGroupId} failed: ${reason}`)
  return { applied: true }
}
