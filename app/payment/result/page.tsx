import type { Metadata } from "next"
import { getAdminDb, timestampMs } from "@/lib/admin-db"
import { getPaymentGateway } from "@/lib/payments"
import { confirmCartPayment } from "@/lib/payments/confirm"
import { PaymentResultView, type PaymentOutcome } from "@/components/payment-result-view"

export const metadata: Metadata = {
  title: "Payment · NazaratJO",
  robots: { index: false },
}

export const dynamic = "force-dynamic"

type SearchParams = { cart?: string }

export default async function PaymentResultPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>
}) {
  const { cart } = await searchParams

  if (!cart || !/^cart_[A-Za-z0-9_]+$/.test(cart)) {
    return <PaymentResultView outcome="unknown" cartGroupId="" />
  }

  let outcome: PaymentOutcome = "unknown"
  let total = 0
  let orderCount = 0
  let paidAtMs: number | undefined

  try {
    const db = getAdminDb()
    const gateway = getPaymentGateway()
    const paymentSnap = await db.doc(`payments/${cart}`).get()
    const payment = paymentSnap.data()

    if (!payment) {
      // Not a card payment (or an invalid cart id) — treat as unknown.
      outcome = "unknown"
    } else if (gateway && payment.status === "initiated" && typeof payment.chargeId === "string") {
      // Webhook may lag behind the redirect — settle it now if captured.
      await confirmCartPayment(db, gateway, cart, payment.chargeId)
    }

    const ordersSnap = await db.collection("orders").where("cartGroupId", "==", cart).get()
    orderCount = ordersSnap.size
    const statuses = ordersSnap.docs.map((d) => String(d.data()?.status ?? ""))
    const first = ordersSnap.docs[0]?.data()
    total = ordersSnap.docs.reduce((sum, d) => sum + Number(d.data()?.total ?? 0), 0)
    paidAtMs = timestampMs(first?.paidAt)

    if (statuses.every((s) => s === "confirmed" || s === "delivered")) {
      outcome = "paid"
    } else if (statuses.every((s) => s === "cancelled")) {
      outcome = "failed"
    } else if (statuses.length > 0) {
      outcome = "pending"
    }
  } catch (error) {
    console.error("[payment:result] Failed to resolve payment:", error)
  }

  return <PaymentResultView outcome={outcome} cartGroupId={cart} total={total} orderCount={orderCount} paidAtMs={paidAtMs} />
}
