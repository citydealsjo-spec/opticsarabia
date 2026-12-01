import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { FieldValue } from "firebase-admin/firestore"
import { getAdminDb, requireAdmin } from "@/lib/admin-db"
import { GOVERNORATE_KEYS, isValidGovernorate, resolveZone } from "@/lib/shipping"

export const runtime = "nodejs"

// ---------------------------------------------------------------------------
// Admin shipping zone management. Clients cannot touch `shipping_zones`
// directly (rules deny all); the public preview endpoint reads via Admin SDK.
// ---------------------------------------------------------------------------

const putSchema = z.object({
  governorate: z.string().min(1).max(20),
  fee: z.number().finite().min(0).max(50),
  freeAbove: z.number().finite().min(0).max(100_000).nullable().optional(),
})

export async function GET(req: NextRequest) {
  const guard = await requireAdmin(req)
  if (!guard.ok) {
    return NextResponse.json({ success: false, error: guard.error }, { status: guard.status })
  }
  try {
    const db = getAdminDb()
    const snap = await db.collection("shipping_zones").get()
    const stored = new Map(snap.docs.map((d) => [d.id, d.data()]))
    const zones = GOVERNORATE_KEYS.map((gov) => {
      const zone = resolveZone(stored.get(gov), gov)
      return {
        governorate: gov,
        fee: zone.fee,
        freeAbove: zone.freeAbove,
        overridden: stored.has(gov),
        updatedAtMs: (() => {
          const ts = stored.get(gov)?.updatedAt
          return ts && typeof ts.toMillis === "function" ? ts.toMillis() : null
        })(),
      }
    })
    return NextResponse.json({ success: true, zones })
  } catch (error) {
    console.error("[shipping:admin] GET failed:", error)
    return NextResponse.json({ success: false, error: "Failed to load zones" }, { status: 500 })
  }
}

export async function PUT(req: NextRequest) {
  const guard = await requireAdmin(req)
  if (!guard.ok) {
    return NextResponse.json({ success: false, error: guard.error }, { status: guard.status })
  }
  let parsed: z.infer<typeof putSchema>
  try {
    parsed = putSchema.parse(await req.json())
  } catch {
    return NextResponse.json({ success: false, error: "Invalid payload" }, { status: 400 })
  }
  if (!isValidGovernorate(parsed.governorate)) {
    return NextResponse.json({ success: false, error: "Invalid payload" }, { status: 400 })
  }

  try {
    const db = getAdminDb()
    await db.doc(`shipping_zones/${parsed.governorate}`).set(
      {
        governorate: parsed.governorate,
        fee: Math.round(parsed.fee * 100) / 100,
        freeAbove:
          parsed.freeAbove && parsed.freeAbove > 0
            ? Math.round(parsed.freeAbove * 100) / 100
            : null,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    )
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("[shipping:admin] PUT failed:", error)
    return NextResponse.json({ success: false, error: "Failed to save zone" }, { status: 500 })
  }
}
