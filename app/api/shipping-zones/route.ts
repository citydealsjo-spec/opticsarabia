import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { getAdminDb } from "@/lib/admin-db"
import { isValidGovernorate, resolveZone, shippingFeeForZone } from "@/lib/shipping"

export const runtime = "nodejs"

// ---------------------------------------------------------------------------
// Public shipping preview — read-only fee data (not sensitive). Used by the
// cart page to show the live per-shop shipping cost. Zone WRITES happen only
// through /api/admin/shipping-zones.
// ---------------------------------------------------------------------------

const querySchema = z.object({
  governorate: z.string().min(1).max(20),
  shops: z.coerce.number().int().min(1).max(50).default(1),
  subtotal: z.coerce.number().min(0).max(100_000).optional(),
})

export async function GET(req: NextRequest) {
  const parsed = querySchema.safeParse({
    governorate: req.nextUrl.searchParams.get("governorate") ?? "",
    shops: req.nextUrl.searchParams.get("shops") ?? 1,
    subtotal: req.nextUrl.searchParams.get("subtotal") ?? undefined,
  })
  if (!parsed.success || !isValidGovernorate(parsed.data.governorate)) {
    return NextResponse.json({ success: false, error: "Invalid query" }, { status: 400 })
  }

  const { governorate, shops, subtotal } = parsed.data

  try {
    const db = getAdminDb()
    const snap = await db.doc(`shipping_zones/${governorate}`).get()
    const zone = resolveZone(snap.data(), governorate)

    let total: number
    if (subtotal !== undefined) {
      // Even split across shop orders — good enough for a preview; checkout
      // computes the authoritative per-shop values inside its transaction.
      const even = subtotal / shops
      total =
        Math.round(
          Array.from({ length: shops }, () => shippingFeeForZone(zone, even)).reduce(
            (s, f) => s + f,
            0,
          ) * 100,
        ) / 100
    } else {
      total = Math.round(zone.fee * shops * 100) / 100
    }

    return NextResponse.json({
      success: true,
      governorate,
      feePerShop: zone.fee,
      shops,
      total,
      freeAbove: zone.freeAbove,
    })
  } catch (error) {
    console.error("[shipping:preview] Failed:", error)
    return NextResponse.json({ success: false, error: "Failed to load shipping" }, { status: 503 })
  }
}
