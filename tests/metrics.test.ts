import { describe, it, expect } from "vitest"
import {
  jordanDayKey,
  goodsValue,
  computeOrderMetrics,
  dailySeries,
  topProducts,
  topVendors,
  type MetricsOrder,
} from "@/lib/metrics"
import { STATIC_SHOP_ID } from "@/lib/checkout-schema"

function order(overrides: Partial<MetricsOrder> & { id: string }): MetricsOrder {
  return {
    shopId: "shop_a",
    status: "delivered",
    subtotal: 100,
    discount: 0,
    shippingFee: 3,
    total: 103,
    refundedAmount: 0,
    createdAtMs: Date.parse("2026-11-20T10:00:00Z"),
    items: [],
    ...overrides,
  }
}

describe("jordanDayKey", () => {
  it("buckets by Jordan time (UTC+3, no DST)", () => {
    // 2026-11-20 22:30 UTC is already 2026-11-21 01:30 in Amman.
    expect(jordanDayKey(Date.parse("2026-11-20T22:30:00Z"))).toBe("2026-11-21")
    // …but 2026-11-20 20:30 UTC is still 2026-11-20 23:30 in Amman.
    expect(jordanDayKey(Date.parse("2026-11-20T20:30:00Z"))).toBe("2026-11-20")
  })
})

describe("goodsValue", () => {
  it("subtracts the discount and never goes below zero", () => {
    expect(goodsValue({ subtotal: 100, discount: 25 })).toBe(75)
    expect(goodsValue({ subtotal: 10, discount: 30 })).toBe(0)
    expect(goodsValue({ subtotal: 42.155 })).toBe(42.16)
  })
})

describe("computeOrderMetrics", () => {
  it("sums GMV, refunds and commission over non-cancelled orders", () => {
    const metrics = computeOrderMetrics(
      [
        order({ id: "o1", subtotal: 100, discount: 0, total: 103 }),
        order({ id: "o2", subtotal: 200, discount: 50, total: 153 }),
        order({ id: "o3", total: 999, status: "cancelled" }),
        order({ id: "o4", subtotal: 80, discount: 0, total: 83, refundedAmount: 83 }),
      ],
      0.1,
    )
    expect(metrics.orderCount).toBe(3)
    expect(metrics.gmv).toBe(339)
    // Commission on goods value only: 10 + 15 + 8 — shipping excluded.
    expect(metrics.commission).toBe(33)
    expect(metrics.refunds).toBe(83)
    expect(metrics.netSales).toBe(256)
    expect(metrics.avgOrderValue).toBe(113)
  })

  it("counts statuses across every order (cancelled included)", () => {
    const metrics = computeOrderMetrics(
      [
        order({ id: "o1", status: "pending" }),
        order({ id: "o2", status: "pending" }),
        order({ id: "o3", status: "delivered" }),
        order({ id: "o4", status: "cancelled" }),
      ],
      0.1,
    )
    expect(metrics.byStatus).toEqual([
      { status: "pending", count: 2 },
      { status: "cancelled", count: 1 },
      { status: "delivered", count: 1 },
    ])
    expect(metrics.orderCount).toBe(3)
  })

  it("handles an empty list", () => {
    const metrics = computeOrderMetrics([], 0.1)
    expect(metrics.orderCount).toBe(0)
    expect(metrics.gmv).toBe(0)
    expect(metrics.avgOrderValue).toBe(0)
    expect(metrics.byStatus).toEqual([])
  })
})

describe("dailySeries", () => {
  // 05:00 UTC on Nov 21 = 08:00 in Amman → "today" is 2026-11-21.
  const now = Date.parse("2026-11-21T05:00:00Z")

  it("returns one bucket per day, zeros included, oldest first", () => {
    const series = dailySeries([], 7, now)
    expect(series).toHaveLength(7)
    expect(series[0].date).toBe("2026-11-15")
    expect(series[series.length - 1].date).toBe("2026-11-21")
    expect(series.every((p) => p.orders === 0 && p.gmv === 0)).toBe(true)
  })

  it("buckets orders onto Jordan days and skips cancelled + undated", () => {
    const series = dailySeries(
      [
        order({ id: "a", total: 50, createdAtMs: Date.parse("2026-11-20T22:30:00Z") }),
        order({ id: "b", total: 70, createdAtMs: Date.parse("2026-11-20T10:00:00Z") }),
        order({ id: "c", total: 999, status: "cancelled", createdAtMs: Date.parse("2026-11-19T10:00:00Z") }),
        order({ id: "d", total: 30, createdAtMs: null }),
      ],
      7,
      now,
    )
    const byDate = new Map(series.map((p) => [p.date, p]))
    expect(byDate.get("2026-11-21")).toEqual({ date: "2026-11-21", orders: 1, gmv: 50 })
    expect(byDate.get("2026-11-20")).toEqual({ date: "2026-11-20", orders: 1, gmv: 70 })
    expect(byDate.get("2026-11-19")).toEqual({ date: "2026-11-19", orders: 0, gmv: 0 })
  })

  it("ignores orders older than the window", () => {
    const series = dailySeries(
      [order({ id: "old", createdAtMs: Date.parse("2026-10-01T10:00:00Z"), total: 10 })],
      3,
      now,
    )
    expect(series.every((p) => p.orders === 0)).toBe(true)
  })
})

describe("topProducts", () => {
  it("aggregates by product id across shops and de-dupes variant lines", () => {
    const stats = topProducts(
      [
        order({
          id: "o1",
          items: [
            { id: "p1", name: "Frame A", price: 10, quantity: 2 },
            { id: "p1::v2", name: "Frame A — Black", price: 12, quantity: 1 },
          ],
        }),
        order({
          id: "o2",
          shopId: "shop_b",
          items: [{ id: "p1::v1", name: "Frame A — Red", price: 11, quantity: 3 }],
        }),
        order({
          id: "o3",
          items: [{ id: "p2", name: "Frame B", price: 100, quantity: 1 }],
          status: "cancelled",
        }),
      ],
      5,
    )
    expect(stats).toHaveLength(1)
    expect(stats[0].id).toBe("p1")
    expect(stats[0].units).toBe(6)
    expect(stats[0].revenue).toBe(65)
  })

  it("sorts by revenue and respects the limit", () => {
    const stats = topProducts(
      [
        order({ id: "o1", items: [{ id: "cheap", name: "Cheap", price: 1, quantity: 1 }] }),
        order({ id: "o2", items: [{ id: "pricey", name: "Pricey", price: 50, quantity: 1 }] }),
      ],
      1,
    )
    expect(stats).toEqual([{ id: "pricey", name: "Pricey", units: 1, revenue: 50 }])
  })
})

describe("topVendors", () => {
  it("excludes the platform shop and cancelled orders", () => {
    const stats = topVendors(
      [
        order({ id: "o1", shopId: "shop_a", total: 100 }),
        order({ id: "o2", shopId: "shop_a", total: 40 }),
        order({ id: "o3", shopId: STATIC_SHOP_ID, total: 999 }),
        order({ id: "o4", shopId: "shop_b", total: 300, status: "cancelled" }),
        order({ id: "o5", shopId: "shop_b", total: 20 }),
      ],
      5,
    )
    expect(stats).toEqual([
      { shopId: "shop_a", orders: 2, gmv: 140 },
      { shopId: "shop_b", orders: 1, gmv: 20 },
    ])
  })
})
