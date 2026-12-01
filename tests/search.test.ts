import { describe, it, expect } from "vitest"
import {
  buildSearchIndex,
  computeFacets,
  filtersToQuery,
  normalizeCategory,
  normalizeText,
  parseSearchFilters,
  priceBounds,
  scoreProduct,
  searchProducts,
  suggestProducts,
  type SearchableProduct,
} from "@/lib/search"
import type { CustomerProduct } from "@/lib/catalog-data"
import { Glasses } from "lucide-react"

function fixtureProduct(overrides: Partial<SearchableProduct> = {}): SearchableProduct {
  return {
    id: "p1",
    nameAr: "نظارة شمسية ريلبان",
    nameEn: "Ray-Ban Sunglasses",
    category: "sunglasses",
    rawCategory: "sunglasses",
    brand: "RayLine",
    shopId: "shop_1",
    shopName: "Optics Amman",
    city: "Amman",
    price: 45,
    rating: 4.5,
    inStock: true,
    createdAtMs: 1000,
    source: "catalog",
    ...overrides,
  }
}

describe("normalizeText (Arabic-aware)", () => {
  it("unifies alef variants", () => {
    expect(normalizeText("أحمد")).toBe(normalizeText("احمد"))
    expect(normalizeText("إربد")).toBe(normalizeText("اربد"))
  })
  it("unifies ya/alef maqsura and ta marbuta", () => {
    expect(normalizeText("عدسى")).toBe(normalizeText("عدسي"))
    expect(normalizeText("عدسة")).toBe(normalizeText("عدسه"))
  })
  it("strips diacritics and tatweel", () => {
    expect(normalizeText("نَظّارَةـ")).toBe(normalizeText("نظارة"))
  })
  it("lowercases latin", () => {
    expect(normalizeText("Ray-Ban")).toBe("ray-ban")
  })
})

describe("normalizeCategory", () => {
  it("maps vendor free-form categories", () => {
    expect(normalizeCategory("eyewear")).toBe("eyeglasses")
    expect(normalizeCategory("Lenses")).toBe("contacts")
    expect(normalizeCategory("sunglasses")).toBe("sunglasses")
    expect(normalizeCategory("accessories")).toBe("accessories")
  })
  it("falls back to eyeglasses", () => {
    expect(normalizeCategory("whatever")).toBe("eyeglasses")
  })
})

describe("buildSearchIndex", () => {
  const catalog: CustomerProduct[] = [
    {
      id: "cat-1",
      category: "contacts",
      accent: { from: "#fff", to: "#eee" },
      icon: Glasses,
      key: "prod_1",
      price: 25,
      rating: 4.8,
    },
  ]
  const i18nAr = { prod_1: { name: "عدسات ملونة", brand: "Unknown", shop: "My Lenses", city: "Amman" } }
  const i18nEn = { prod_1: { name: "Colored lenses", brand: "Unknown", shop: "My Lenses", city: "Amman" } }

  it("merges catalog + firestore products", () => {
    const index = buildSearchIndex(
      catalog,
      i18nAr,
      i18nEn,
      [
        {
          id: "fb-1",
          name: "Vendor Frame",
          price: 12.5,
          category: "eyewear",
          stock: 3,
          shopId: "v1",
          shopName: "Vendor Shop",
          createdAt: { seconds: 1700000000 },
        },
      ],
    )
    expect(index).toHaveLength(2)
    const vendor = index.find((p) => p.id === "fb-1")!
    expect(vendor.source).toBe("firestore")
    expect(vendor.category).toBe("eyeglasses")
    expect(vendor.inStock).toBe(true)
    expect(vendor.createdAtMs).toBe(1700000000000)
  })

  it("drops 'Unknown' brands", () => {
    const index = buildSearchIndex(catalog, i18nAr, i18nEn, [])
    expect(index[0].brand).toBeUndefined()
  })

  it("drops malformed firestore products", () => {
    const index = buildSearchIndex(catalog, i18nAr, i18nEn, [
      { id: "bad", price: -3, stock: 1 }, // no name, negative price
    ])
    expect(index).toHaveLength(1)
  })
})

describe("scoreProduct", () => {
  const product = fixtureProduct()

  it("exact name match scores highest", () => {
    expect(scoreProduct(product, "Ray-Ban Sunglasses")).toBeGreaterThanOrEqual(10)
  })
  it("partial Arabic name matches", () => {
    expect(scoreProduct(product, "نظارة")).toBeGreaterThan(0)
  })
  it("normalized Arabic matches despite diacritics/alef", () => {
    expect(scoreProduct(fixtureProduct({ nameAr: "نَظّارة طبية" }), "نظاره طبيه")).toBeGreaterThan(0)
  })
  it("no match returns 0", () => {
    expect(scoreProduct(product, "zzzz")).toBe(0)
  })
  it("brand match scores", () => {
    expect(scoreProduct(product, "RayLine")).toBeGreaterThan(0)
  })
})

describe("searchProducts", () => {
  const products = [
    fixtureProduct({ id: "a", price: 45, category: "sunglasses", nameEn: "Aviator", rating: 4.5 }),
    fixtureProduct({ id: "b", price: 10, category: "contacts", nameEn: "Daily lens", rating: 4.9 }),
    fixtureProduct({ id: "c", price: 90, category: "eyeglasses", nameEn: "Titanium frame", rating: 4.0, inStock: false }),
    fixtureProduct({ id: "d", price: 30, category: "sunglasses", nameEn: "Wayfarer", rating: 3.0 }),
  ]

  it("filters by category facet", () => {
    const result = searchProducts(products, { ...baseFilters(), categories: ["sunglasses"] })
    expect(result.total).toBe(2)
    expect(result.items.every((p) => p.category === "sunglasses")).toBe(true)
  })

  it("filters by price range", () => {
    expect(searchProducts(products, { ...baseFilters(), minPrice: 20, maxPrice: 50 }).total).toBe(2)
  })

  it("in-stock only hides sold-out items", () => {
    const result = searchProducts(products, { ...baseFilters(), inStockOnly: true })
    expect(result.items.find((p) => p.id === "c")).toBeUndefined()
  })

  it("sorts by price ascending", () => {
    const result = searchProducts(products, { ...baseFilters(), sort: "price-asc" })
    expect(result.items.map((p) => p.price)).toEqual([10, 30, 45, 90])
  })

  it("sorts by rating", () => {
    const result = searchProducts(products, { ...baseFilters(), sort: "rating" })
    expect(result.items[0].id).toBe("b")
  })

  it("paginates", () => {
    const result = searchProducts(products, { ...baseFilters(), perPage: 2, page: 2 })
    expect(result.items).toHaveLength(2)
    expect(result.page).toBe(2)
    expect(result.pageCount).toBe(2)
  })

  it("text query filters non-matches", () => {
    expect(searchProducts(products, { ...baseFilters(), q: "aviator" }).total).toBe(1)
  })
})

describe("computeFacets (disjunctive)", () => {
  const products = [
    fixtureProduct({ id: "a", category: "sunglasses", brand: "RayLine", city: "Amman" }),
    fixtureProduct({ id: "b", category: "sunglasses", brand: "RayLine", city: "Irbid" }),
    fixtureProduct({ id: "c", category: "contacts", brand: undefined, city: "Amman" }),
  ]

  it("city facet counts ignore the city filter itself", () => {
    const facets = computeFacets(products, { ...baseFilters(), cities: ["Amman"] })
    // With city=Amman active, the city facet still shows Irbid (disjunctive).
    expect(facets.cities.find((o) => o.value === "Irbid")?.count).toBe(1)
    // but the category facet is affected by the city filter
    expect(facets.categories.find((o) => o.value === "contacts")?.count).toBe(1)
  })

  it("counts are per current result set", () => {
    const facets = computeFacets(products, baseFilters())
    expect(facets.categories.find((o) => o.value === "sunglasses")?.count).toBe(2)
    expect(facets.brands.find((o) => o.value === "RayLine")?.count).toBe(2)
  })
})

describe("parseSearchFilters / filtersToQuery", () => {
  it("round-trips filters", () => {
    const filters = {
      ...baseFilters(),
      q: "ray",
      categories: ["sunglasses", "contacts"],
      brands: ["RayLine"],
      minPrice: 10,
      maxPrice: 50,
      inStockOnly: true,
      minRating: 4,
      sort: "price-asc" as const,
      page: 3,
    }
    const params = filtersToQuery(filters)
    const parsed = parseSearchFilters(params)
    expect(parsed).toEqual(filters)
  })

  it("rejects invalid sort and clamps page", () => {
    const params = new URLSearchParams("sort=bogus&page=-4")
    const parsed = parseSearchFilters(params)
    expect(parsed.sort).toBe("relevance")
    expect(parsed.page).toBe(1)
  })
})

describe("suggestProducts", () => {
  it("returns ranked suggestions", () => {
    const products = [
      fixtureProduct({ id: "a", nameEn: "Ray-Ban Aviator", nameAr: "ريلبان أفياتور" }),
      fixtureProduct({ id: "b", nameEn: "Daily contacts", nameAr: "عدسات يومية", brand: undefined }),
    ]
    const suggestions = suggestProducts(products, "ray", 5, "en")
    expect(suggestions).toHaveLength(1)
    expect(suggestions[0].id).toBe("a")
    expect(suggestions[0].name).toBe("Ray-Ban Aviator")
  })

  it("returns nothing for short queries", () => {
    expect(suggestProducts([fixtureProduct()], "r", 5)).toHaveLength(0)
  })
})

describe("priceBounds", () => {
  it("computes min/max", () => {
    const products = [fixtureProduct({ price: 5 }), fixtureProduct({ price: 100 })]
    expect(priceBounds(products)).toEqual({ min: 5, max: 100 })
    expect(priceBounds([])).toEqual({ min: 0, max: 0 })
  })
})

function baseFilters() {
  return {
    q: "",
    categories: [] as string[],
    brands: [] as string[],
    shops: [] as string[],
    cities: [] as string[],
    tones: [] as string[],
    minPrice: undefined as number | undefined,
    maxPrice: undefined as number | undefined,
    inStockOnly: false,
    minRating: 0,
    sort: "relevance" as const,
    page: 1,
    perPage: 24,
  }
}

describe("scoreProduct — Arabic morphology", () => {
  it("matches singular queries against plural names via stem prefix", () => {
    // عدسة (singular lens) should match عدسات (plural) in a product name
    const product = fixtureProduct({ nameAr: "عدسات جونسون يومية", nameEn: "J&J daily lenses" })
    expect(scoreProduct(product, "عدسة")).toBeGreaterThan(0)
    // نظارة matches نظارات
    const frames = fixtureProduct({ nameAr: "نظارات شمسية", nameEn: "Sunglasses" })
    expect(scoreProduct(frames, "نظارة")).toBeGreaterThan(0)
  })
  it("still requires real overlap", () => {
    const product = fixtureProduct({ nameAr: "عدسات", nameEn: "lenses" })
    expect(scoreProduct(product, "ساعات")).toBe(0)
  })
})
