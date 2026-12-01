import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { FieldValue, type Firestore } from "firebase-admin/firestore"
import { getAdminDb, uidFromRequest, isPlatformAdmin } from "@/lib/admin-db"
import { getPaymentGateway, PAYMENT_CURRENCY } from "@/lib/payments"
import {
  canTransitionReturn,
  computeRefundAmount,
  isFullRefund,
  type ReturnStatus,
  type ReturnType,
} from "@/lib/returns"
import { clampCommissionRate, commissionRateFromEnv, entriesForRefund } from "@/lib/ledger"
import { returnDecisionEmail, sendEmail } from "@/lib/email"
import { buildReturnDecisionNotification, isNotifiableUser } from "@/lib/notifications"
import { writeNotifications } from "@/lib/notifications-server"
import { STATIC_SHOP_ID } from "@/lib/checkout-schema"

export const runtime = "nodejs"

const actionSchema = z.object({
  action: z.enum(["approve", "reject", "refund", "cancel"]),
  note: z.string().trim().max(500).optional(),
})

type ReturnDoc = {
  orderId: string
  cartGroupId?: string
  customerId: string
  customerName?: string
  customerEmail?: string
  shopId: string
  items?: Array<{ id: string; name: string; price: number; quantity: number }>
  itemIds?: string[]
  refundAmount?: number
  type: ReturnType
  reason: string
  status: ReturnStatus
}

type OrderDoc = {
  cartGroupId: string
  shopId: string
  status: string
  total: number
  items: Array<{ id: string; name: string; price: number; quantity: number }>
  paymentMethod?: string
  paymentStatus?: string
  refundedAmount?: number
  buyerName?: string
}

/**
 * POST /api/returns/[id] — authorized transitions of a return request.
 *  - approve / reject / refund : the owning vendor or a platform admin
 *  - cancel                   : the customer who opened the request
 * The `refund` action executes the actual money movement: gateway refund for
 * card payments, ledger reversal for COD, plus stock restore on full
 * cancellations.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params

  let body: ReturnTypeOfAction
  try {
    body = actionSchema.parse(await req.json())
  } catch (error) {
    const message = error instanceof z.ZodError ? error.issues[0]?.message ?? "Invalid request" : "Invalid request"
    return NextResponse.json({ success: false, error: message }, { status: 400 })
  }

  const uid = await uidFromRequest(req)
  if (!uid) {
    return NextResponse.json({ success: false, error: "Sign in required." }, { status: 401 })
  }

  let db: Firestore
  try {
    db = getAdminDb()
  } catch {
    return NextResponse.json({ success: false, error: "Service unavailable." }, { status: 503 })
  }

  const returnRef = db.doc(`return_requests/${id}`)
  const returnSnap = await returnRef.get()
  if (!returnSnap.exists) {
    return NextResponse.json({ success: false, error: "Return request not found." }, { status: 404 })
  }
  const ret = { ...returnSnap.data() } as ReturnDoc

  const admin = await isPlatformAdmin(uid)
  const isVendor = ret.shopId === uid
  const isCustomer = ret.customerId === uid

  const actionPermitted =
    (body.action === "cancel" && isCustomer) ||
    (body.action !== "cancel" && (isVendor || admin))
  if (!actionPermitted) {
    return NextResponse.json({ success: false, error: "You are not allowed to update this request." }, { status: 403 })
  }

  const targetStatus: Record<typeof body.action, ReturnStatus> = {
    approve: "approved",
    reject: "rejected",
    refund: "refunded",
    cancel: "cancelled",
  }
  const next = targetStatus[body.action]
  if (!canTransitionReturn(ret.status, next)) {
    return NextResponse.json(
      { success: false, error: `Cannot move a ${ret.status} request to ${next}.` },
      { status: 409 },
    )
  }

  // ---- Simple transitions (approve / reject / cancel) ----
  if (body.action !== "refund") {
    await returnRef.update({
      status: next,
      resolutionNote: body.note ?? "",
      resolvedBy: uid,
      resolvedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    })
    if (ret.customerEmail && body.action !== "cancel") {
      void sendEmail({
        to: ret.customerEmail,
        subject: `Your NazaratJO request ${id} — ${next}`,
        html: returnDecisionEmail({
          buyerName: ret.customerName ?? "Customer",
          requestId: id,
          approved: body.action === "approve",
          refunded: false,
          amount: ret.refundAmount ?? 0,
        }),
      }).catch((err) => console.error("[returns] Email failed:", err))
    }
    // In-app notification to the buyer (best effort).
    if (isNotifiableUser(ret.customerId)) {
      await writeNotifications(db, [
        buildReturnDecisionNotification({
          buyerId: ret.customerId,
          orderId: ret.orderId,
          status: next,
          refundAmount: ret.refundAmount,
        }),
      ])
    }
    return NextResponse.json({ success: true, status: next })
  }

  // ---- Refund (the money-moving path) ----
  const orderSnap = await db.doc(`orders/${ret.orderId}`).get()
  if (!orderSnap.exists) {
    return NextResponse.json({ success: false, error: "Linked order not found." }, { status: 404 })
  }
  const order = { ...orderSnap.data() } as OrderDoc
  const orderRef = orderSnap.ref

  const paymentMethod = order.paymentMethod === "card" ? "card" : "cod"
  const refundAmount = computeRefundAmount(
    {
      status: order.status,
      total: order.total,
      items: order.items,
      refundedAmount: order.refundedAmount,
    },
    ret.itemIds,
  )
  if (refundAmount <= 0) {
    return NextResponse.json({ success: false, error: "Nothing left to refund on this order." }, { status: 409 })
  }

  // Card refunds go through the gateway, against the cart's single charge.
  let gatewayRefundId: string | undefined
  if (paymentMethod === "card") {
    const gateway = getPaymentGateway()
    if (!gateway) {
      return NextResponse.json({ success: false, error: "Payment gateway not configured." }, { status: 503 })
    }
    if (!ret.cartGroupId) {
      return NextResponse.json({ success: false, error: "Order has no payment reference." }, { status: 409 })
    }
    const paymentSnap = await db.doc(`payments/${ret.cartGroupId}`).get()
    const payment = paymentSnap.data()
    if (!paymentSnap.exists || !payment || payment.status !== "paid") {
      return NextResponse.json({ success: false, error: "No captured payment to refund." }, { status: 409 })
    }
    const alreadyRefunded = Number(payment.refundedAmount ?? 0)
    const chargeAmount = Number(payment.amount ?? 0)
    if (alreadyRefunded + refundAmount > chargeAmount + 1e-9) {
      return NextResponse.json(
        { success: false, error: "Refund exceeds the captured payment amount." },
        { status: 409 },
      )
    }

    try {
      const refund = await gateway.createRefund({
        chargeId: String(payment.chargeId),
        amount: refundAmount,
        currency: PAYMENT_CURRENCY,
        reason: `${ret.type}: ${ret.reason}`.slice(0, 200),
        reference: ret.orderId,
      })
      gatewayRefundId = refund.refundId
      await db.doc(`payments/${ret.cartGroupId}`).update({
        refundedAmount: FieldValue.increment(refundAmount),
        updatedAt: FieldValue.serverTimestamp(),
      })
    } catch (error) {
      console.error("[returns] Gateway refund failed:", error)
      return NextResponse.json(
        { success: false, error: "The payment provider rejected the refund. Try again later." },
        { status: 502 },
      )
    }
  }

  // ---- Persist: return doc, order doc, vendor ledger ----
  const defaultCommission = commissionRateFromEnv(process.env.DEFAULT_COMMISSION_RATE)
  let commissionRate = defaultCommission
  try {
    const vendorSnap = await db.doc(`users/${ret.shopId}`).get()
    commissionRate = clampCommissionRate(vendorSnap.data()?.commissionRate, defaultCommission)
  } catch {
    /* keep default */
  }

  const full = isFullRefund(
    { status: order.status, total: order.total, items: order.items, refundedAmount: order.refundedAmount },
    refundAmount,
  )
  const isCancellation = ret.type === "cancellation"

  try {
    await db.runTransaction(async (tx) => {
      const freshReturn = await tx.get(returnRef)
      if (freshReturn.data()?.status !== ret.status) {
        throw Object.assign(new Error("Request was already updated."), { statusCode: 409 })
      }

      tx.update(returnRef, {
        status: "refunded",
        refundAmount,
        refundMethod: paymentMethod,
        refundId: gatewayRefundId ?? null,
        resolutionNote: body.note ?? "",
        resolvedBy: uid,
        resolvedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      })

      tx.update(orderRef, {
        refundedAmount: FieldValue.increment(refundAmount),
        ...(full && isCancellation ? { status: "cancelled" } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      })

      // Vendor ledger reversal (platform shop has no ledger).
      if (ret.shopId !== STATIC_SHOP_ID) {
        for (const entry of entriesForRefund(refundAmount, commissionRate, paymentMethod)) {
          tx.set(db.collection("ledger_entries").doc(), {
            ...entry,
            vendorId: ret.shopId,
            orderId: ret.orderId,
            cartGroupId: ret.cartGroupId ?? null,
            note: `return_request:${id}`,
            createdAt: FieldValue.serverTimestamp(),
          })
        }
      }

      // Full cancellations also return the stock to the vendor.
      if (full && isCancellation && ret.shopId !== STATIC_SHOP_ID) {
        for (const line of order.items) {
          tx.update(db.doc(`products/${line.id}`), {
            stock: FieldValue.increment(line.quantity),
            updatedAt: FieldValue.serverTimestamp(),
          })
        }
      }
    })
  } catch (error) {
    const statusCode =
      typeof error === "object" && error !== null && "statusCode" in error
        ? Number((error as { statusCode: number }).statusCode)
        : 500
    const message = error instanceof Error ? error.message : "Refund failed."
    console.error("[returns] Refund transaction failed:", error)
    return NextResponse.json({ success: false, error: message }, { status: statusCode })
  }

  if (ret.customerEmail) {
    void sendEmail({
      to: ret.customerEmail,
      subject: `Your refund for NazaratJO order — ${refundAmount.toFixed(2)} JOD`,
      html: returnDecisionEmail({
        buyerName: ret.customerName ?? "Customer",
        requestId: id,
        approved: true,
        refunded: true,
        amount: refundAmount,
      }),
    }).catch((err) => console.error("[returns] Email failed:", err))
  }

  // In-app notification to the buyer (best effort).
  if (isNotifiableUser(ret.customerId)) {
    await writeNotifications(db, [
      buildReturnDecisionNotification({
        buyerId: ret.customerId,
        orderId: ret.orderId,
        status: "refunded",
        refundAmount,
      }),
    ])
  }

  console.info(
    `[returns] ${id} refunded ${refundAmount} JOD (${paymentMethod}) on order ${ret.orderId}` +
      (gatewayRefundId ? ` gateway=${gatewayRefundId}` : ""),
  )
  return NextResponse.json({ success: true, status: "refunded", refundAmount, refundId: gatewayRefundId })
}

type ReturnTypeOfAction = z.infer<typeof actionSchema>
