import { describe, it, expect } from "vitest"
import {
  computeDiscount,
  normalizeCouponCode,
  round2,
  splitDiscountByOrders,
  validateCoupon,
  type CouponDoc,
} from "@/lib/coupons"

const doc = (over: Partial<CouponDoc> = {}): CouponDoc => ({
  code: "WELCOME10",
  type: "percent",
  value: 10,
  ...over,
})

describe("normalizeCouponCode", () => {
  it("uppercases and trims", () => {
    expect(normalizeCouponCode("  save 20 ")).toBe("SAVE 20")
    expect(normalizeCouponCode("welcome10")).toBe("WELCOME10")
  })
  it("caps the length", () => {
    expect(normalizeCouponCode("x".repeat(100)).length).toBe(40)
  })
})

describe("computeDiscount", () => {
  it("percent discounts", () => {
    expect(computeDiscount(doc({ type: "percent", value: 10 }), 100)).toBe(10)
    expect(computeDiscount(doc({ type: "percent", value: 25 }), 33.33)).toBe(8.33)
  })
  it("percent is clamped to 0-100", () => {
    expect(computeDiscount(doc({ type: "percent", value: 150 }), 100)).toBe(100)
    expect(computeDiscount(doc({ type: "percent", value: -5 }), 100)).toBe(0)
  })
  it("fixed discounts cap at the subtotal", () => {
    expect(computeDiscount(doc({ type: "fixed", value: 5 }), 49.99)).toBe(5)
    expect(computeDiscount(doc({ type: "fixed", value: 50 }), 5)).toBe(5)
  })
  it("maxDiscount caps percent coupons", () => {
    expect(computeDiscount(doc({ type: "percent", value: 50, maxDiscount: 20 }), 100)).toBe(20)
    expect(computeDiscount(doc({ type: "percent", value: 50, maxDiscount: 0 }), 100)).toBe(50)
  })
  it("non-positive subtotals yield zero", () => {
    expect(computeDiscount(doc(), 0)).toBe(0)
    expect(computeDiscount(doc(), -10)).toBe(0)
  })
})

describe("validateCoupon", () => {
  const NOW = 1_700_000_000_000
  it("accepts a healthy coupon", () => {
    const res = validateCoupon(doc(), 100, NOW)
    expect(res).toEqual({ ok: true, discount: 10 })
  })
  it("rejects missing/inactive docs", () => {
    expect(validateCoupon(null, 100, NOW)).toEqual({ ok: false, reason: "invalid" })
    expect(validateCoupon(doc({ active: false }), 100, NOW)).toEqual({
      ok: false,
      reason: "inactive",
    })
  })
  it("rejects expired coupons (valid up to and including expiresAtMs)", () => {
    const c = doc({ expiresAtMs: NOW })
    expect(validateCoupon(c, 100, NOW)).toEqual({ ok: true, discount: 10 })
    expect(validateCoupon(c, 100, NOW + 1)).toEqual({ ok: false, reason: "expired" })
  })
  it("enforces minimum subtotal", () => {
    const c = doc({ minSubtotal: 50 })
    expect(validateCoupon(c, 49.99, NOW)).toEqual({ ok: false, reason: "min_subtotal" })
    expect(validateCoupon(c, 50, NOW).ok).toBe(true)
  })
  it("enforces usage limits", () => {
    const c = doc({ usageLimit: 5, usedCount: 5 })
    expect(validateCoupon(c, 100, NOW)).toEqual({ ok: false, reason: "usage_limit" })
    expect(validateCoupon(doc({ usageLimit: 5, usedCount: 4 }), 100, NOW).ok).toBe(true)
  })
  it("no usage limit means unlimited", () => {
    expect(validateCoupon(doc({ usedCount: 9999 }), 100, NOW).ok).toBe(true)
  })
  it("rejects empty carts", () => {
    expect(validateCoupon(doc(), 0, NOW)).toEqual({ ok: false, reason: "empty_cart" })
  })
})

describe("splitDiscountByOrders", () => {
  it("splits proportionally", () => {
    const shares = splitDiscountByOrders(10, [100, 50, 50])
    expect(shares).toEqual([5, 2.5, 2.5])
  })
  it("sum of shares equals the total discount (rounding remainder absorbed)", () => {
    const shares = splitDiscountByOrders(10, [33.33, 33.33, 33.34])
    expect(round2(shares.reduce((s, d) => s + d, 0))).toBe(10)
  })
  it("never discounts an order below zero", () => {
    const shares = splitDiscountByOrders(15, [5, 100])
    expect(shares[0]).toBeGreaterThanOrEqual(0)
    expect(shares[0]).toBeLessThanOrEqual(5)
    expect(round2(shares.reduce((s, d) => s + d, 0))).toBeLessThanOrEqual(15)
  })
  it("single order takes the whole discount capped at its total", () => {
    expect(splitDiscountByOrders(50, [20])).toEqual([20])
    expect(splitDiscountByOrders(50, [100])).toEqual([50])
  })
  it("handles empty carts", () => {
    expect(splitDiscountByOrders(10, [])).toEqual([])
  })
  it("zero discount splits to zeros", () => {
    expect(splitDiscountByOrders(0, [10, 20])).toEqual([0, 0])
  })
})

describe("round2", () => {
  it("avoids float drift", () => {
    expect(round2(0.1 + 0.2)).toBe(0.3)
    expect(round2(8.3251)).toBe(8.33)
    expect(round2(8.3249)).toBe(8.32)
  })
})
