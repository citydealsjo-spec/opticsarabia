import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { FieldValue } from "firebase-admin/firestore"
import { getAdminDb, uidFromRequest } from "@/lib/admin-db"
import {
  computeAggregate,
  hasDeliveredItemForProduct,
  isValidBuyerName,
  REVIEW_COMMENT_MAX,
  REVIEW_COMMENT_MIN,
  REVIEW_NAME_MAX,
  REVIEW_RATING_MAX,
  REVIEW_RATING_MIN,
} from "@/lib/reviews"

export const runtime = "nodejs"

// ---------------------------------------------------------------------------
// Product reviews.
//   GET  /api/reviews?productId=...  → published reviews + aggregate
//   POST /api/reviews                → create (verified buyers only)
//   GET  /api/reviews/eligibility    → can this user review the product?
//
// The reviews collection is otherwise closed to clients (see rules) — every
// path runs through the Admin SDK so eligibility, duplicates and moderation
// are server-authoritative.
// ---------------------------------------------------------------------------

const productIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9_-]+$/, "invalid product id")

const createSchema = z.object({
  productId: productIdSchema,
  rating: z.number().int().min(REVIEW_RATING_MIN).max(REVIEW_RATING_MAX),
  comment: z.string().trim().min(REVIEW_COMMENT_MIN).max(REVIEW_COMMENT_MAX),
  lang: z.enum(["ar", "en"]).default("ar"),
})

export async function GET(req: NextRequest) {
  const productId = productIdSchema.safeParse(req.nextUrl.searchParams.get("productId") ?? "")
  if (!productId.success) {
    return NextResponse.json({ success: false, error: "Invalid product id" }, { status: 400 })
  }

  try {
    const db = getAdminDb()
    const snap = await db
      .collection("reviews")
      .where("productId", "==", productId.data)
      .orderBy("createdAt", "desc")
      .limit(50)
      .get()

    const reviews = snap.docs
      .filter((d) => (d.data()?.status ?? "published") === "published")
      .map((d) => {
        const data = d.data()
        return {
          id: d.id,
          buyerName: String(data.buyerName ?? "").slice(0, REVIEW_NAME_MAX),
          rating: Number(data.rating),
          comment: String(data.comment ?? ""),
          lang: data.lang === "en" ? "en" : "ar",
          createdAtMs:
            data.createdAt && typeof data.createdAt.toMillis === "function"
              ? data.createdAt.toMillis()
              : null,
        }
      })

    return NextResponse.json({
      success: true,
      reviews,
      aggregate: computeAggregate(reviews.map((r) => r.rating)),
    })
  } catch (error) {
    console.error("[reviews] GET failed:", error)
    return NextResponse.json({ success: false, error: "Failed to load reviews" }, { status: 503 })
  }
}

export async function POST(req: NextRequest) {
  const uid = await uidFromRequest(req)
  if (!uid) {
    return NextResponse.json({ success: false, reason: "signin" }, { status: 401 })
  }

  let parsed: z.infer<typeof createSchema>
  try {
    parsed = createSchema.parse(await req.json())
  } catch {
    return NextResponse.json({ success: false, reason: "invalid" }, { status: 400 })
  }

  try {
    const db = getAdminDb()

    // --- Duplicate guard: one review per buyer per product ---
    const existing = await db
      .collection("reviews")
      .where("productId", "==", parsed.productId)
      .where("buyerId", "==", uid)
      .limit(1)
      .get()
    if (!existing.empty) {
      return NextResponse.json({ success: false, reason: "already_reviewed" }, { status: 409 })
    }

    // --- Verified-purchase eligibility: delivered order with this product ---
    const ordersSnap = await db
      .collection("orders")
      .where("buyerId", "==", uid)
      .where("status", "==", "delivered")
      .orderBy("createdAt", "desc")
      .limit(100)
      .get()
    const matchedOrderId = hasDeliveredItemForProduct(
      ordersSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as { status?: unknown; items?: { id?: unknown }[] }),
      })),
      parsed.productId,
    )
    if (!matchedOrderId) {
      return NextResponse.json({ success: false, reason: "not_eligible" }, { status: 403 })
    }

    // --- Resolve buyer display name ---
    const userSnap = await db.doc(`users/${uid}`).get()
    const rawName = userSnap.data()?.name
    const buyerName = isValidBuyerName(rawName) ? rawName.trim() : "Customer"

    const reviewRef = db.collection("reviews").doc()
    await reviewRef.set({
      productId: parsed.productId,
      orderId: matchedOrderId,
      buyerId: uid,
      buyerName,
      rating: parsed.rating,
      comment: parsed.comment.trim(),
      lang: parsed.lang,
      status: "published",
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    })

    const created = await reviewRef.get()
    const createdAtMs =
      created.data()?.createdAt && typeof created.data()!.createdAt.toMillis === "function"
        ? created.data()!.createdAt.toMillis()
        : null

    return NextResponse.json({
      success: true,
      review: {
        id: reviewRef.id,
        buyerName,
        rating: parsed.rating,
        comment: parsed.comment.trim(),
        lang: parsed.lang,
        createdAtMs,
      },
    })
  } catch (error) {
    console.error("[reviews] POST failed:", error)
    return NextResponse.json({ success: false, reason: "server_error" }, { status: 500 })
  }
}
