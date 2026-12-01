import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { FieldValue } from "firebase-admin/firestore"
import { getAdminDb, requireAdmin } from "@/lib/admin-db"

export const runtime = "nodejs"

// ---------------------------------------------------------------------------
// Admin review moderation: list everything, hide/publish individual reviews.
// ---------------------------------------------------------------------------

const patchSchema = z.object({
  id: z.string().trim().min(1).max(128),
  status: z.enum(["published", "hidden"]),
})

export async function GET(req: NextRequest) {
  const guard = await requireAdmin(req)
  if (!guard.ok) {
    return NextResponse.json({ success: false, error: guard.error }, { status: guard.status })
  }
  try {
    const db = getAdminDb()
    const snap = await db.collection("reviews").orderBy("createdAt", "desc").limit(100).get()
    const reviews = snap.docs.map((d) => {
      const data = d.data()
      return {
        id: d.id,
        productId: String(data.productId ?? ""),
        buyerName: String(data.buyerName ?? ""),
        rating: Number(data.rating ?? 0),
        comment: String(data.comment ?? ""),
        status: data.status === "hidden" ? "hidden" : "published",
        createdAtMs:
          data.createdAt && typeof data.createdAt.toMillis === "function"
            ? data.createdAt.toMillis()
            : null,
      }
    })
    return NextResponse.json({ success: true, reviews })
  } catch (error) {
    console.error("[reviews:admin] GET failed:", error)
    return NextResponse.json({ success: false, error: "Failed to load reviews" }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest) {
  const guard = await requireAdmin(req)
  if (!guard.ok) {
    return NextResponse.json({ success: false, error: guard.error }, { status: guard.status })
  }
  let parsed: z.infer<typeof patchSchema>
  try {
    parsed = patchSchema.parse(await req.json())
  } catch {
    return NextResponse.json({ success: false, error: "Invalid payload" }, { status: 400 })
  }
  try {
    const db = getAdminDb()
    await db.doc(`reviews/${parsed.id}`).update({
      status: parsed.status,
      updatedAt: FieldValue.serverTimestamp(),
    })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("[reviews:admin] PATCH failed:", error)
    return NextResponse.json({ success: false, error: "Failed to update review" }, { status: 500 })
  }
}
