import { NextResponse } from "next/server"
import type { Firestore } from "firebase-admin/firestore"
import { getAdminDb, requireAdmin } from "@/lib/admin-db"
import { commissionRateFromEnv } from "@/lib/ledger"
import {
  computeOrderMetrics,
  dailySeries,
  topProducts,
  topVendors,
  type MetricsOrder,
} from "@/lib/metrics"

export const runtime = "nodejs"

/** Analytics window: orders are aggregated over the last 90 days (max 500). */
const WINDOW_DAYS = 90
const WINDOW_START_MS = WINDOW_DAYS * 24 * 60 * 60 * 1000
const ORDER_LIMIT = 500
const CHART_DAYS = 14
const TOP_LIMIT = 5

/** Map a raw order document to the pure-metrics input shape. */
function toMetricsOrder(id: string, data: Record<string, unknown>): MetricsOrder {
  const createdAt = data.createdAt as { _seconds?: number; seconds?: number } | undefined
  const createdAtMs =
    typeof createdAt?._seconds === "number"
      ? createdAt._seconds * 1000
      : typeof createdAt?.seconds === "number"
        ? createdAt.seconds * 1000
        : null
  const items = Array.isArray(data.items) ? data.items : []
  return {
    id,
    shopId: String(data.shopId ?? "unknown"),
    status: String(data.status ?? "pending"),
    subtotal: Number(data.subtotal ?? data.total ?? 0),
    discount: Number(data.discount ?? 0) || 0,
    shippingFee: Number(data.shippingFee ?? 0) || 0,
    total: Number(data.total ?? 0),
    refundedAmount: Number(data.refundedAmount ?? 0) || 0,
    createdAtMs,
    items: items.map((raw) => {
      const line = (raw ?? {}) as Record<string, unknown>
      return {
        id: String(line.id ?? "unknown"),
        name: String(line.name ?? "unknown"),
        price: Number(line.price ?? 0),
        quantity: Number(line.quantity ?? 0),
      }
    }),
  }
}

/** GET — platform analytics over recent orders (admins only). */
export async function GET(req: Request) {
  const guard = await requireAdmin(req)
  if (!guard.ok) {
    return NextResponse.json({ success: false, error: guard.error }, { status: guard.status })
  }

  let db: Firestore
  try {
    db = getAdminDb()
  } catch {
    return NextResponse.json({ success: false, error: "Service unavailable." }, { status: 503 })
  }

  const sinceMs = Date.now() - WINDOW_START_MS
  let orders: MetricsOrder[] = []
  try {
    const snap = await db
      .collection("orders")
      .orderBy("createdAt", "desc")
      .limit(ORDER_LIMIT)
      .get()
    orders = snap.docs
      .map((doc) => toMetricsOrder(doc.id, doc.data() as Record<string, unknown>))
      .filter((order) => order.createdAtMs === null || order.createdAtMs >= sinceMs)
  } catch (error) {
    console.error("[metrics] Failed to load orders:", error)
    return NextResponse.json(
      { success: false, error: "Could not load order analytics." },
      { status: 500 },
    )
  }

  const commissionRate = commissionRateFromEnv(process.env.DEFAULT_COMMISSION_RATE)
  const metrics = computeOrderMetrics(orders, commissionRate)
  const series = dailySeries(orders, CHART_DAYS, Date.now())
  const products = topProducts(orders, TOP_LIMIT)
  const vendors = topVendors(orders, TOP_LIMIT)

  // Enrich the vendor ranking with shop names (best effort).
  const vendorNames = new Map<string, string>()
  await Promise.all(
    vendors.map(async (vendor) => {
      try {
        const snap = await db.doc(`users/${vendor.shopId}`).get()
        const name = snap.data()?.shopName
        if (typeof name === "string" && name) vendorNames.set(vendor.shopId, name)
      } catch {
        /* name stays the id */
      }
    }),
  )

  return NextResponse.json(
    {
      success: true,
      windowDays: WINDOW_DAYS,
      commissionRate,
      metrics,
      series,
      topProducts: products,
      topVendors: vendors.map((vendor) => ({
        ...vendor,
        shopName: vendorNames.get(vendor.shopId) ?? vendor.shopId,
      })),
    },
    { headers: { "cache-control": "no-store" } },
  )
}
