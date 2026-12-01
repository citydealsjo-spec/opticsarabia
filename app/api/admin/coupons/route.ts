import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { FieldValue } from "firebase-admin/firestore"
import { getAdminDb, requireAdmin } from "@/lib/admin-db"
import { normalizeCouponCode, round2 } from "@/lib/coupons"

export const runtime = "nodejs"

// ---------------------------------------------------------------------------
// Admin coupon management. Clients have NO direct Firestore access to
// `coupons` (rules deny everything) — all access flows through this route.
// ---------------------------------------------------------------------------

const createSchema = z.object({
  code: z.string().min(2).max(40),
  type: z.enum(["percent", "fixed"]),
  value: z.number().finite().min(0.01).max(100_000),
  minSubtotal: z.number().finite().min(0).max(100_000).optional(),
  maxDiscount: z.number().finite().min(0).max(100_000).optional(),
  expiresAt: z.string().optional(), // ISO date string from <input type="date">
  usageLimit: z.number().int().min(1).max(1_000_000).optional(),
  note: z.string().max(300).optional(),
})


function toTimestamp(value: string | undefined): FirebaseFirestore.Timestamp | undefined {
  if (!value) return undefined
  const ms = Date.parse(value)
  if (!Number.isFinite(ms)) return undefined
  return FirebaseFirestore.Timestamp.fromMillis(ms)
}

export async function GET(req: NextRequest) {
  const guard = await requireAdmin(req)
  if (!guard.ok) {
    return NextResponse.json({ success: false, error: guard.error }, { status: guard.status })
  }
  try {
    const db = getAdminDb()
    const snap = await db.collection("coupons").orderBy("createdAt", "desc").limit(200).get()
    const coupons = snap.docs.map((d) => {
      const data = d.data()
      return {
        id: d.id,
        code: data.code,
        type: data.type,
        value: data.value,
        minSubtotal: data.minSubtotal ?? null,
        maxDiscount: data.maxDiscount ?? null,
        usageLimit: data.usageLimit ?? null,
        usedCount: data.usedCount ?? 0,
        active: data.active !== false,
        note: data.note ?? "",
        expiresAtMs:
          data.expiresAt && typeof data.expiresAt.toMillis === "function"
            ? data.expiresAt.toMillis()
            : null,
        createdAtMs:
          data.createdAt && typeof data.createdAt.toMillis === "function"
            ? data.createdAt.toMillis()
            : null,
      }
    })
    return NextResponse.json({ success: true, coupons })
  } catch (error) {
    console.error("[coupons:admin] List failed:", error)
    return NextResponse.json({ success: false, error: "Failed to load coupons" }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const guard = await requireAdmin(req)
  if (!guard.ok) {
    return NextResponse.json({ success: false, error: guard.error }, { status: guard.status })
  }
  let parsed: z.infer<typeof createSchema>
  try {
    parsed = createSchema.parse(await req.json())
  } catch {
    return NextResponse.json({ success: false, error: "Invalid coupon payload" }, { status: 400 })
  }

  // Semantic validation beyond the shape: percent coupons stay in 0-100.
  if (parsed.type === "percent" && parsed.value > 100) {
    return NextResponse.json({ success: false, error: "Invalid coupon payload" }, { status: 400 })
  }

  const code = normalizeCouponCode(parsed.code)
  if (!code || code === "") {
    return NextResponse.json({ success: false, error: "Invalid coupon payload" }, { status: 400 })
  }

  try {
    const db = getAdminDb()
    const ref = db.doc(`coupons/${code}`)
    const existing = await ref.get()
    if (existing.exists) {
      return NextResponse.json({ success: false, error: "Coupon code already exists" }, { status: 409 })
    }

    await ref.set({
      code,
      type: parsed.type,
      value: round2(parsed.value),
      minSubtotal: parsed.minSubtotal ? round2(parsed.minSubtotal) : 0,
      maxDiscount: parsed.maxDiscount ? round2(parsed.maxDiscount) : null,
      expiresAt: toTimestamp(parsed.expiresAt) ?? null,
      usageLimit: parsed.usageLimit ?? null,
      usedCount: 0,
      active: true,
      note: parsed.note?.trim() ?? "",
      createdBy: guard.uid,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    })

    return NextResponse.json({ success: true, code })
  } catch (error) {
    console.error("[coupons:admin] Create failed:", error)
    return NextResponse.json({ success: false, error: "Failed to create coupon" }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest) {
  const guard = await requireAdmin(req)
  if (!guard.ok) {
    return NextResponse.json({ success: false, error: guard.error }, { status: guard.status })
  }
  const schema = z.object({ code: z.string().min(1).max(40), active: z.boolean() })
  let parsed: z.infer<typeof schema>
  try {
    parsed = schema.parse(await req.json())
  } catch {
    return NextResponse.json({ success: false, error: "Invalid payload" }, { status: 400 })
  }
  try {
    const db = getAdminDb()
    await db.doc(`coupons/${normalizeCouponCode(parsed.code)}`).update({
      active: parsed.active,
      updatedAt: FieldValue.serverTimestamp(),
    })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("[coupons:admin] Toggle failed:", error)
    return NextResponse.json({ success: false, error: "Failed to update coupon" }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  const guard = await requireAdmin(req)
  if (!guard.ok) {
    return NextResponse.json({ success: false, error: guard.error }, { status: guard.status })
  }
  const code = normalizeCouponCode(req.nextUrl.searchParams.get("code") ?? "")
  if (!code) {
    return NextResponse.json({ success: false, error: "Missing code" }, { status: 400 })
  }
  try {
    const db = getAdminDb()
    await db.doc(`coupons/${code}`).delete()
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("[coupons:admin] Delete failed:", error)
    return NextResponse.json({ success: false, error: "Failed to delete coupon" }, { status: 500 })
  }
}
