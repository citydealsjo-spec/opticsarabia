import { describe, it, expect } from "vitest"
import {
  DEFAULT_SHIPPING_FEES,
  GOVERNORATE_KEYS,
  isValidGovernorate,
  resolveZone,
  shippingFeeForZone,
  shippingPreview,
} from "@/lib/shipping"

describe("governorates", () => {
  it("covers the 12 Jordanian governorates", () => {
    expect(GOVERNORATE_KEYS).toHaveLength(12)
    expect(isValidGovernorate("amman")).toBe(true)
    expect(isValidGovernorate("aqaba")).toBe(true)
  })
  it("rejects unknown values", () => {
    expect(isValidGovernorate("berlin")).toBe(false)
    expect(isValidGovernorate("")).toBe(false)
    expect(isValidGovernorate(42)).toBe(false)
  })
})

describe("resolveZone", () => {
  it("falls back to the default fee when the doc is missing/invalid", () => {
    expect(resolveZone(null, "amman").fee).toBe(DEFAULT_SHIPPING_FEES.amman)
    expect(resolveZone({ fee: "abc" }, "irbid").fee).toBe(DEFAULT_SHIPPING_FEES.irbid)
    expect(resolveZone({ fee: -5 }, "zarqa").fee).toBe(DEFAULT_SHIPPING_FEES.zarqa)
    expect(resolveZone({ fee: 999 }, "madaba").fee).toBe(DEFAULT_SHIPPING_FEES.madaba)
  })
  it("uses the stored fee and clamps to sane bounds", () => {
    expect(resolveZone({ fee: 3.75 }, "amman").fee).toBe(3.75)
    expect(resolveZone({ fee: 0 }, "amman").fee).toBe(0)
  })
  it("handles the free-shipping threshold", () => {
    const zone = resolveZone({ fee: 3, freeAbove: 50 }, "amman")
    expect(zone.freeAbove).toBe(50)
    expect(resolveZone({ fee: 3, freeAbove: 0 }, "amman").freeAbove).toBeNull()
    expect(resolveZone({ fee: 3 }, "amman").freeAbove).toBeNull()
  })
})

describe("shippingFeeForZone", () => {
  it("charges the zone fee below the threshold", () => {
    const zone = resolveZone({ fee: 3, freeAbove: 50 }, "amman")
    expect(shippingFeeForZone(zone, 49.99)).toBe(3)
    expect(shippingFeeForZone(zone, 0)).toBe(3)
  })
  it("is free at/above the threshold", () => {
    const zone = resolveZone({ fee: 3, freeAbove: 50 }, "amman")
    expect(shippingFeeForZone(zone, 50)).toBe(0)
    expect(shippingFeeForZone(zone, 120)).toBe(0)
  })
  it("always charges when no threshold is set", () => {
    const zone = resolveZone({ fee: 2.5 }, "amman")
    expect(shippingFeeForZone(zone, 500)).toBe(2.5)
  })
})

describe("shippingPreview", () => {
  it("multiplies per distinct shop order", () => {
    const zone = resolveZone({ fee: 2.5 }, "amman")
    expect(shippingPreview(zone, [10, 20, 30])).toEqual({ feePerShop: 2.5, shops: 3, total: 7.5 })
  })
  it("applies free-shipping per shop order", () => {
    const zone = resolveZone({ fee: 3, freeAbove: 50 }, "amman")
    const preview = shippingPreview(zone, [60, 10])
    expect(preview.total).toBe(3) // first shop free, second charged
  })
  it("empty cart has no shipping", () => {
    const zone = resolveZone({ fee: 2.5 }, "amman")
    expect(shippingPreview(zone, []).total).toBe(0)
  })
})
