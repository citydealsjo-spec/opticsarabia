import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { getAdminDb, uidFromRequest } from "@/lib/admin-db"
import { hasDeliveredItemForProduct } from "@/lib/reviews"

export const runtime = "nodejs"

const productIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9_-]+$/, "invalid product id")

/** Preflight for the review form: is this signed-in buyer eligible yet? */
export async function GET(req: NextRequest) {
  const uid = await uidFromRequest(req)
  if (!uid) {
    return NextResponse.json({ eligible: false, reason: "signin" })
  }

  const productId = productIdSchema.safeParse(req.nextUrl.searchParams.get("productId") ?? "")
  if (!productId.success) {
    return NextResponse.json({ eligible: false, reason: "invalid" })
  }

  try {
    const db = getAdminDb()

    // Already reviewed?
    const existing = await db
      .collection("reviews")
      .where("productId", "==", productId.data)
      .where("buyerId", "==", uid)
      .limit(1)
      .get()
    if (!existing.empty) {
      return NextResponse.json({ eligible: false, reason: "already_reviewed" })
    }

    // Owns a delivered order with the product?
    const ordersSnap = await db
      .collection("orders")
      .where("buyerId", "==", uid)
      .where("status", "==", "delivered")
      .orderBy("createdAt", "desc")
      .limit(100)
      .get()
    const orderId = hasDeliveredItemForProduct(
      ordersSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as { status?: unknown; items?: { id?: unknown }[] }),
      })),
      productId.data,
    )
    if (!orderId) {
      return NextResponse.json({ eligible: false, reason: "not_eligible" })
    }

    return NextResponse.json({ eligible: true, reason: "ok" })
  } catch (error) {
    console.error("[reviews:eligibility] Failed:", error)
    return NextResponse.json({ eligible: false, reason: "server_error" })
  }
}
