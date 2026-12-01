import { describe, it, expect } from "vitest"
import { relatedProducts, relatedScore } from "@/lib/related"
import type { SearchableProduct } from "@/lib/search"

function product(overrides: Partial<SearchableProduct> & { id: string }): SearchableProduct {
  return {
    nameAr: `منتج ${overrides.id}`,
    nameEn: `Product ${overrides.id}`,
    category: "eyeglasses",
    rawCategory: "eyeglasses",
    shopId: "shop_a",
    shopName: "Shop A",
    city: "Amman",
    price: 50,
    rating: 4,
    inStock: true,
    source: "firestore",
    createdAtMs: 0,
    ...overrides,
  }
}

const viewed = product({ id: "viewed", brand: "RayBan", shopId: "shop_a", city: "Amman" })

describe("relatedScore", () => {
  it("excludes the product itself", () => {
    expect(relatedScore(viewed, viewed)).toBe(-1)
  })
  it("excludes other categories", () => {
    expect(relatedScore(viewed, product({ id: "x", category: "sunglasses" }))).toBe(-1)
  })
  it("rewards same shop, brand and city", () => {
    const base = relatedScore(viewed, product({ id: "far", city: "Irbid", shopId: "shop_z" }))
    const sameShop = relatedScore(viewed, product({ id: "same", city: "Irbid", shopId: "shop_a" }))
    const sameBrand = relatedScore(
      viewed,
      product({ id: "brand", city: "Irbid", brand: "RayBan", shopId: "shop_z" }),
    )
    expect(sameShop).toBeGreaterThan(base)
    expect(sameBrand).toBeGreaterThan(base)
  })
})

describe("relatedProducts", () => {
  const all = [
    viewed,
    product({ id: "same_shop", shopId: "shop_a", price: 40 }),
    product({ id: "far_city", city: "Aqaba", price: 30, shopId: "shop_z" }),
    product({ id: "sunglasses", category: "sunglasses" }),
    product({ id: "same_brand", brand: "RayBan", price: 45, shopId: "shop_z" }),
    product({ id: "sold_out", inStock: false, shopId: "shop_a" }),
  ]

  it("returns same-category products except the viewed one", () => {
    const related = relatedProducts(all, viewed, 4)
    expect(related.map((r) => r.id)).not.toContain("viewed")
    expect(related.map((r) => r.id)).not.toContain("sunglasses")
    expect(related).toHaveLength(4)
  })
  it("ranks in-stock items ahead of sold-out ones", () => {
    const related = relatedProducts(all, viewed, 5)
    expect(related.map((r) => r.id)).toContain("sold_out")
    expect(related[related.length - 1].id).toBe("sold_out")
  })
  it("scores the same shop above a distant shop", () => {
    const related = relatedProducts(all, viewed, 5)
    expect(related[0].id).toBe("same_shop")
  })
  it("respects the limit", () => {
    expect(relatedProducts(all, viewed, 2)).toHaveLength(2)
  })
})
