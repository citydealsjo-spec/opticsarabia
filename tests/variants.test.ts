import { describe, it, expect } from "vitest"
import {
  makeLineId,
  normalizeVariants,
  parseLineId,
  resolveLine,
} from "@/lib/variants"

describe("parseLineId", () => {
  it("splits composite ids", () => {
    expect(parseLineId("prod_1::v-black")).toEqual({ productId: "prod_1", variantId: "v-black" })
  })
  it("passes plain ids through", () => {
    expect(parseLineId("prod_1")).toEqual({ productId: "prod_1" })
  })
  it("treats malformed composites as plain ids", () => {
    expect(parseLineId("::v-black")).toEqual({ productId: "::v-black" })
    expect(parseLineId("prod_1::")).toEqual({ productId: "prod_1::" })
  })
})

describe("makeLineId", () => {
  it("round-trips with parseLineId", () => {
    expect(parseLineId(makeLineId("prod_1", "v-42"))).toEqual({
      productId: "prod_1",
      variantId: "v-42",
    })
  })
})

describe("normalizeVariants", () => {
  it("accepts a healthy list", () => {
    const variants = normalizeVariants([
      { id: "v-black", labelAr: "أسود", labelEn: "Black", priceDelta: 0, stock: 10, colorHex: "#111111" },
      { id: "v-gold", labelAr: "ذهبي", labelEn: "Gold", priceDelta: 5.5, stock: 3 },
    ])
    expect(variants).toHaveLength(2)
    expect(variants[0]).toEqual({
      id: "v-black",
      labelAr: "أسود",
      labelEn: "Black",
      priceDelta: 0,
      stock: 10,
      colorHex: "#111111",
    })
  })
  it("drops invalid entries without throwing", () => {
    const variants = normalizeVariants([
      null,
      { id: "bad id!", labelEn: "x" },
      { id: "ok", labelAr: "" },
      { labelEn: "no id" },
      { id: "v-ok", labelEn: "OK", priceDelta: "NaN", stock: -5 },
    ])
    expect(variants).toHaveLength(1)
    expect(variants[0].id).toBe("v-ok")
    expect(variants[0].priceDelta).toBe(0)
    expect(variants[0].stock).toBe(0)
  })
  it("caps the list at 20 and clamps values", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      id: `v-${i}`,
      labelEn: `V${i}`,
      priceDelta: 999_999,
      stock: 500_000,
    }))
    const variants = normalizeVariants(many)
    expect(variants).toHaveLength(20)
    expect(variants[0].priceDelta).toBe(10_000)
    expect(variants[0].stock).toBe(100_000)
  })
  it("rejects non-arrays", () => {
    expect(normalizeVariants(undefined)).toEqual([])
    expect(normalizeVariants("nope")).toEqual([])
    expect(normalizeVariants({ id: "v" })).toEqual([])
  })
})

describe("resolveLine", () => {
  const product = {
    name: "Aviator Frame",
    price: 25,
    variants: [
      { id: "v-black", labelAr: "أسود", labelEn: "Black", priceDelta: 0, stock: 4 },
      { id: "v-gold", labelAr: "ذهبي", labelEn: "Gold", priceDelta: 5, stock: 0 },
    ],
  }

  it("plain line on a variant-less product keeps doc stock (null here)", () => {
    const res = resolveLine({ name: "Basic", price: 10 }, undefined)
    expect(res).toEqual({ price: 10, stock: null, name: "Basic", variant: null })
  })
  it("variant line gets base price + delta", () => {
    const res = resolveLine(product, "v-gold")
    expect(res?.price).toBe(30)
    expect(res?.stock).toBe(0)
    expect(res?.name).toBe("Aviator Frame — Gold")
  })
  it("variant lines are rejected on plain products", () => {
    expect(resolveLine({ name: "Basic", price: 10 }, "v-black")).toBeNull()
  })
  it("variant products require a selection", () => {
    expect(resolveLine(product, undefined)).toBeNull()
  })
  it("unknown variants are rejected", () => {
    expect(resolveLine(product, "v-nope")).toBeNull()
  })
  it("negative price deltas are clamped at zero total", () => {
    const discounted = { name: "Sale", price: 5, variants: [{ id: "v", labelEn: "V", priceDelta: -10, stock: 1 }] }
    expect(resolveLine(discounted, "v")?.price).toBe(0)
  })
  it("products without a numeric price are rejected", () => {
    expect(resolveLine({ name: "X", price: "free" }, undefined)).toBeNull()
    expect(resolveLine({ name: "X" }, undefined)).toBeNull()
  })
})
