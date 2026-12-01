import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { getAdminDb } from "@/lib/admin-db"
import { normalizeCouponCode, validateCoupon, type CouponDoc } from "@/lib/coupons"

export const runtime = "nodejs"

// ---------------------------------------------------------------------------
// Public coupon preview — validates a code against a cart subtotal without
// creating anything. Checkout re-validates authoritatively inside its
// transaction; this endpoint only powers the cart page's live preview.
// ---------------------------------------------------------------------------

const limiter = new Map<string, { count: number; resetAt: number }>()
const WINDOW_MS = 10 * 60 * 1000
const MAX_PER_WINDOW = 20

let lastCleanup = Date.now()

function allow(ip: string, now: number): boolean {
  if (now - lastCleanup > 60_000) {
    for (const [key, entry] of limiter) {
      if (entry.resetAt < now) limiter.delete(key)
    }
    lastCleanup = now
  }
  const entry = limiter.get(ip)
  if (!entry || entry.resetAt < now) {
    limiter.set(ip, { count: 1, resetAt: now + WINDOW_MS })
    return true
  }
  if (entry.count >= MAX_PER_WINDOW) return false
  entry.count += 1
  return true
}

const bodySchema = z.object({
  code: z.string().min(1).max(40),
  subtotal: z.number().finite().min(0).max(100_000),
})

export async function POST(req: NextRequest) {
  const now = Date.now()
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown"
  if (!allow(ip, now)) {
    return NextResponse.json(
      { success: false, reason: "rate_limited" },
      { status: 429 },
    )
  }

  let parsed: z.infer<typeof bodySchema>
  try {
    parsed = bodySchema.parse(await req.json())
  } catch {
    return NextResponse.json({ success: false, reason: "invalid" }, { status: 400 })
  }

  const code = normalizeCouponCode(parsed.code)
  if (!code) {
    return NextResponse.json({ success: false, reason: "invalid" }, { status: 400 })
  }

  try {
    const db = getAdminDb()
    const snap = await db.doc(`coupons/${code}`).get()
    const data = snap.data() as unknown as
      | (Omit<CouponDoc, "expiresAtMs"> & { expiresAt?: { seconds?: number } })
      | undefined
    if (!data) {
      return NextResponse.json({ success: false, reason: "invalid" }, { status: 200 })
    }

    const coupon: CouponDoc = {
      ...data,
      code,
      expiresAtMs:
        data.expiresAt && typeof data.expiresAt.seconds === "number"
          ? data.expiresAt.seconds * 1000
          : undefined,
    }

    const result = validateCoupon(coupon, parsed.subtotal, now)
    if (!result.ok) {
      return NextResponse.json({ success: false, reason: result.reason }, { status: 200 })
    }
    return NextResponse.json({
      success: true,
      code,
      discount: result.discount,
    })
  } catch (error) {
    console.error("[coupons:validate] Failed:", error)
    return NextResponse.json({ success: false, reason: "server_error" }, { status: 503 })
  }
}
