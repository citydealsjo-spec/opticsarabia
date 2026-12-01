import { NextRequest, NextResponse } from "next/server"
import { FieldValue } from "firebase-admin/firestore"
import { getAdminDb } from "@/lib/admin-db"
import { getPaymentGateway } from "@/lib/payments"
import { confirmCartPayment, failCartPayment } from "@/lib/payments/confirm"
import { normalizeTapStatus } from "@/lib/payments/tap"

export const runtime = "nodejs"

/**
 * Tap server-to-server webhook (the `post.url` of every charge/refund).
 *
 * Security: every payload is verified with the HMAC-SHA256 `hashstring`
 * header before anything is trusted, and charges are re-fetched from the
 * Tap API before orders are confirmed (defense in depth).
 */
export async function POST(req: NextRequest) {
  const gateway = getPaymentGateway()
  if (!gateway) {
    return NextResponse.json({ error: "payments not configured" }, { status: 503 })
  }

  let body: Record<string, unknown>
  try {
    body = (await req.json()) as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 })
  }

  const hashstring = req.headers.get("hashstring") ?? ""
  if (!hashstring) {
    return NextResponse.json({ error: "missing hashstring" }, { status: 401 })
  }

  // ---- Build the hash fields (charge vs refund have different `created`) ----
  const id = str(body.id)
  const amount = numToTapString(body.amount)
  const currency = str(body.currency)
  const reference = (body.reference ?? {}) as Record<string, unknown>
  const fields = {
    id,
    amount,
    currency,
    gateway_reference: str(reference.gateway),
    payment_reference: str(reference.payment),
    status: str(body.status),
    created:
      body.object === "refund"
        ? str(body.created)
        : str((body.transaction as Record<string, unknown> | undefined)?.created),
  }

  if (!id) {
    return NextResponse.json({ error: "missing id" }, { status: 400 })
  }
  if (!gateway.verifyCallbackHash(fields, hashstring)) {
    console.warn(`[payments:webhook] Rejected bad signature for ${id}`)
    return NextResponse.json({ error: "invalid signature" }, { status: 401 })
  }

  const db = getAdminDb()
  const cartGroupId =
    str((body.metadata as Record<string, unknown> | undefined)?.udf1) ||
    str(reference.order)

  try {
    // ---- Charges ----
    if (body.object === "charge") {
      if (!cartGroupId) return NextResponse.json({ error: "missing reference" }, { status: 400 })
      const status = normalizeTapStatus(str(body.status))

      if (status === "captured") {
        await confirmCartPayment(db, gateway, cartGroupId, id)
      } else if (status === "failed" || status === "cancelled" || status === "voided") {
        await failCartPayment(db, cartGroupId, `charge_${status}`)
      }
      // initiated / in_progress / unknown: nothing to settle yet.
      return NextResponse.json({ received: true })
    }

    // ---- Refunds ----
    if (body.object === "refund") {
      const status = str(body.status).toUpperCase()
      // Keep a durable record so support can audit every refund.
      await db
        .collection("refunds")
        .doc(id)
        .set(
          {
            refundId: id,
            chargeId: str(body.charge_id),
            amount: Number(body.amount ?? 0),
            currency,
            status,
            cartGroupId: cartGroupId ?? null,
            raw: body,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        )
      return NextResponse.json({ received: true })
    }

    return NextResponse.json({ received: true, ignored: str(body.object) })
  } catch (error) {
    console.error("[payments:webhook] Processing failed:", error)
    // 500 makes Tap retry the webhook later.
    return NextResponse.json({ error: "processing failed" }, { status: 500 })
  }
}

function str(value: unknown): string {
  return value === undefined || value === null ? "" : String(value)
}

/** Tap sends amounts as JSON numbers; hash uses the plain string form. */
function numToTapString(value: unknown): string {
  if (value === undefined || value === null) return ""
  if (typeof value === "number") return String(value)
  return String(value)
}
