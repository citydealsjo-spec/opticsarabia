import { describe, it, expect } from "vitest"
import {
  DEFAULT_LOW_STOCK_THRESHOLD,
  normalizeLowStockThreshold,
  stockState,
  crossedThreshold,
} from "@/lib/stock"
import { buildLowStockNotification, NOTIFICATION_TYPES } from "@/lib/notifications"

describe("normalizeLowStockThreshold", () => {
  it("defaults non-numeric input to 5", () => {
    expect(normalizeLowStockThreshold(undefined)).toBe(DEFAULT_LOW_STOCK_THRESHOLD)
    expect(normalizeLowStockThreshold("8" as unknown)).toBe(DEFAULT_LOW_STOCK_THRESHOLD)
    expect(normalizeLowStockThreshold(Number.NaN)).toBe(DEFAULT_LOW_STOCK_THRESHOLD)
  })
  it("clamps into the 0…1000 integer range", () => {
    expect(normalizeLowStockThreshold(-4)).toBe(0)
    expect(normalizeLowStockThreshold(7.9)).toBe(7)
    expect(normalizeLowStockThreshold(5000)).toBe(1000)
  })
})

describe("stockState", () => {
  it("treats null stock as unmanaged", () => {
    expect(stockState(null, 5)).toBe("unmanaged")
    expect(stockState(undefined, 5)).toBe("unmanaged")
  })
  it("zero stock is out regardless of the threshold", () => {
    expect(stockState(0, 0)).toBe("out")
    expect(stockState(0, 5)).toBe("out")
  })
  it("low when 0 < stock <= threshold", () => {
    expect(stockState(5, 5)).toBe("low")
    expect(stockState(1, 5)).toBe("low")
    expect(stockState(6, 5)).toBe("ok")
  })
  it("threshold 0 disables the low warning", () => {
    expect(stockState(2, 0)).toBe("ok")
  })
})

describe("crossedThreshold", () => {
  it("fires on the first crossing of the threshold", () => {
    expect(crossedThreshold(7, 4, 5)).toBe(true)
    expect(crossedThreshold(6, 5, 5)).toBe(true)
  })
  it("does not re-fire while already at/below the threshold", () => {
    expect(crossedThreshold(4, 2, 5)).toBe(false)
    expect(crossedThreshold(5, 4, 5)).toBe(false)
  })
  it("sold out always alerts, even with the threshold disabled", () => {
    expect(crossedThreshold(2, 0, 0)).toBe(true)
    expect(crossedThreshold(1, 0, 5)).toBe(true)
  })
  it("never fires for restocks", () => {
    expect(crossedThreshold(2, 10, 5)).toBe(false)
    expect(crossedThreshold(0, 20, 0)).toBe(false)
  })
})

describe("buildLowStockNotification", () => {
  it("builds a bilingual vendor notification", () => {
    const doc = buildLowStockNotification({
      vendorId: "shop_1",
      productName: "Acetate Frame A",
      remaining: 3,
    })
    expect(doc.type).toBe("low_stock")
    expect(doc.userId).toBe("shop_1")
    expect(doc.titleEn).toContain("Low stock")
    expect(doc.bodyEn).toContain("Acetate Frame A")
    expect(doc.bodyEn).toContain("3")
    expect(doc.bodyAr).toContain("3")
    expect(doc.read).toBe(false)
  })
  it("is part of the canonical notification types", () => {
    expect(NOTIFICATION_TYPES).toContain("low_stock")
  })
})
