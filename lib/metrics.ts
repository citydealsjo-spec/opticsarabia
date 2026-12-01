/**
 * Platform analytics — pure aggregation helpers.
 *
 * Used by /api/admin/metrics (server, Admin SDK) and the admin dashboard
 * Metrics tab (client, via that API). All functions are pure so the math
 * is unit-testable (tests/metrics.test.ts).
 *
 * Conventions:
 *  - Cancelled orders never count towards GMV/AOV/commission (nothing was sold).
 *  - `pending_payment` orders count (the buyer intends to pay; the webhook
 *    later confirms or cancels them).
 *  - Commission is estimated on the goods subtotal only (subtotal - discount),
 *    mirroring the ledger rule: shipping passes through to the vendor.
 *  - Day buckets use Jordan time (UTC+3) so the chart shows Jordanian
 *    business days regardless of the server's timezone.
 */

import { STATIC_SHOP_ID } from "./checkout-schema"
import { parseLineId } from "./variants"

/** Jordan's fixed UTC+3 offset (no DST) — used for day bucketing. */
const JORDAN_OFFSET_MS = 3 * 60 * 60 * 1000

export type MetricsOrderLine = {
  id: string
  name: string
  price: number
  quantity: number
}

export type MetricsOrder = {
  id: string
  shopId: string
  status: string
  subtotal: number
  discount?: number
  shippingFee?: number
  total: number
  refundedAmount?: number
  /** epoch ms (null while serverTimestamp is still pending) */
  createdAtMs: number | null
  items: MetricsOrderLine[]
}

export type StatusCount = { status: string; count: number }

export type OrderMetrics = {
  orderCount: number
  gmv: number
  refunds: number
  netSales: number
  commission: number
  avgOrderValue: number
  byStatus: StatusCount[]
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

/** Jordan-local calendar day (YYYY-MM-DD) for an epoch-ms timestamp. */
export function jordanDayKey(ms: number): string {
  return new Date(ms + JORDAN_OFFSET_MS).toISOString().slice(0, 10)
}

/** Goods value that commission applies to (post-discount subtotal, >= 0). */
export function goodsValue(order: Pick<MetricsOrder, "subtotal" | "discount">): number {
  return Math.max(0, round2(order.subtotal - (order.discount ?? 0)))
}

/** Aggregate a list of orders into the headline KPIs. */
export function computeOrderMetrics(orders: MetricsOrder[], commissionRate: number): OrderMetrics {
  const active = orders.filter((o) => o.status !== "cancelled")

  const gmv = round2(active.reduce((sum, o) => sum + o.total, 0))
  const refunds = round2(active.reduce((sum, o) => sum + (o.refundedAmount ?? 0), 0))
  const commission = round2(
    active.reduce((sum, o) => sum + goodsValue(o) * commissionRate, 0),
  )

  const counts = new Map<string, number>()
  for (const order of orders) {
    counts.set(order.status, (counts.get(order.status) ?? 0) + 1)
  }

  return {
    orderCount: active.length,
    gmv,
    refunds,
    netSales: round2(gmv - refunds),
    commission,
    avgOrderValue: active.length > 0 ? round2(gmv / active.length) : 0,
    byStatus: [...counts.entries()]
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count || a.status.localeCompare(b.status)),
  }
}

export type DaySeriesPoint = { date: string; orders: number; gmv: number }

/** Daily order/GMV series for the last `days` days (inclusive of today,
 *  Jordan time). Every day is present — zero-days included — oldest first. */
export function dailySeries(
  orders: MetricsOrder[],
  days: number,
  nowMs: number,
): DaySeriesPoint[] {
  const span = Math.max(1, Math.min(90, Math.trunc(days)))
  const points: DaySeriesPoint[] = []
  const byKey = new Map<string, DaySeriesPoint>()

  // Anchor the window: today 00:00 Jordan time, then walk back `span` days.
  const today = jordanDayKey(nowMs)
  const anchorMs = Date.parse(`${today}T00:00:00Z`) - JORDAN_OFFSET_MS
  for (let i = span - 1; i >= 0; i--) {
    const key = jordanDayKey(anchorMs - i * 24 * 60 * 60 * 1000)
    const point: DaySeriesPoint = { date: key, orders: 0, gmv: 0 }
    points.push(point)
    byKey.set(key, point)
  }

  for (const order of orders) {
    if (order.createdAtMs === null || order.status === "cancelled") continue
    const point = byKey.get(jordanDayKey(order.createdAtMs))
    if (!point) continue
    point.orders += 1
    point.gmv = round2(point.gmv + order.total)
  }

  return points
}

export type TopProduct = { id: string; name: string; units: number; revenue: number }

/** Best-selling products by revenue (cancelled orders excluded). */
export function topProducts(orders: MetricsOrder[], limit = 5): TopProduct[] {
  const stats = new Map<string, TopProduct>()
  for (const order of orders) {
    if (order.status === "cancelled") continue
    for (const line of order.items) {
      // Cart line ids may be composite (`productId::variantId`).
      const { productId } = parseLineId(line.id)
      const entry = stats.get(productId) ?? {
        id: productId,
        name: line.name,
        units: 0,
        revenue: 0,
      }
      entry.units += line.quantity
      entry.revenue = round2(entry.revenue + line.price * line.quantity)
      stats.set(productId, entry)
    }
  }
  return [...stats.values()]
    .sort((a, b) => b.revenue - a.revenue || b.units - a.units || a.name.localeCompare(b.name))
    .slice(0, Math.max(1, limit))
}

export type TopVendor = { shopId: string; orders: number; gmv: number }

/** Best-performing vendor shops by GMV (platform shop + cancelled excluded). */
export function topVendors(orders: MetricsOrder[], limit = 5): TopVendor[] {
  const stats = new Map<string, TopVendor>()
  for (const order of orders) {
    if (order.status === "cancelled" || order.shopId === STATIC_SHOP_ID) continue
    const entry = stats.get(order.shopId) ?? { shopId: order.shopId, orders: 0, gmv: 0 }
    entry.orders += 1
    entry.gmv = round2(entry.gmv + order.total)
    stats.set(order.shopId, entry)
  }
  return [...stats.values()]
    .sort((a, b) => b.gmv - a.gmv || b.orders - a.orders || a.shopId.localeCompare(b.shopId))
    .slice(0, Math.max(1, limit))
}
