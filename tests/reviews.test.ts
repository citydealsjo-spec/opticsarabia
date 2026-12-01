import { describe, it, expect } from "vitest"
import {
  computeAggregate,
  hasDeliveredItemForProduct,
  isValidComment,
  isValidRating,
} from "@/lib/reviews"

describe("hasDeliveredItemForProduct", () => {
  const order = (over: Record<string, unknown>) => ({
    id: "ord_123",
    status: "delivered",
    items: [{ id: "prod-a" }],
    ...over,
  })

  it("matches a delivered order containing the product", () => {
    expect(hasDeliveredItemForProduct([order({})], "prod-a")).toBe("ord_123")
  })
  it("ignores non-delivered orders", () => {
    expect(hasDeliveredItemForProduct([order({ status: "pending" })], "prod-a")).toBeNull()
    expect(hasDeliveredItemForProduct([order({ status: "cancelled" })], "prod-a")).toBeNull()
  })
  it("ignores delivered orders without the product", () => {
    expect(hasDeliveredItemForProduct([order({ items: [{ id: "prod-b" }] })], "prod-a")).toBeNull()
    expect(hasDeliveredItemForProduct([order({ items: [] })], "prod-a")).toBeNull()
    expect(hasDeliveredItemForProduct([order({ items: undefined })], "prod-a")).toBeNull()
  })
  it("scans all orders and returns the matching one", () => {
    const orders = [
      order({ id: "ord_1", status: "pending" }),
      order({ id: "ord_2", items: [{ id: "prod-b" }] }),
      order({ id: "ord_3", items: [{ id: "prod-c" }, { id: "prod-a" }] }),
    ]
    expect(hasDeliveredItemForProduct(orders, "prod-a")).toBe("ord_3")
  })
  it("tolerates malformed entries", () => {
    expect(
      hasDeliveredItemForProduct(
        [order({ items: [null, { broken: true }, { id: "prod-a" }] })] as never,
        "prod-a",
      ),
    ).toBe("ord_123")
  })
})

describe("isValidRating", () => {
  it("accepts integers 1-5", () => {
    expect(isValidRating(1)).toBe(true)
    expect(isValidRating(5)).toBe(true)
  })
  it("rejects everything else", () => {
    expect(isValidRating(0)).toBe(false)
    expect(isValidRating(6)).toBe(false)
    expect(isValidRating(4.5)).toBe(false)
    expect(isValidRating("5")).toBe(false)
    expect(isValidRating(undefined)).toBe(false)
  })
})

describe("isValidComment", () => {
  it("enforces length bounds on trimmed text", () => {
    expect(isValidComment("  great lenses, fast delivery  ")).toBe(true)
    expect(isValidComment("short")).toBe(false)
    expect(isValidComment("x".repeat(1001))).toBe(false)
    expect(isValidComment("   ")).toBe(false)
    expect(isValidComment(42 as never)).toBe(false)
  })
})

describe("computeAggregate", () => {
  it("empty set", () => {
    expect(computeAggregate([])).toEqual({ avg: 0, count: 0 })
  })
  it("rounds to one decimal", () => {
    expect(computeAggregate([5, 4, 4])).toEqual({ avg: 4.3, count: 3 })
    expect(computeAggregate([5, 5])).toEqual({ avg: 5, count: 2 })
  })
})
