/**
 * Marketplace search engine — pure functions, no framework imports.
 *
 * Used by:
 *  - app/search/page.tsx            (server-rendered results)
 *  - app/category/[slug]/page.tsx   (category landing pages)
 *  - app/api/search/suggest/route.ts (header autocomplete)
 *  - tests/search.test.ts
 */

import type { CustomerProduct } from "./catalog-data"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type NormalizedCategory = "eyeglasses" | "sunglasses" | "contacts" | "accessories"

export type SearchableProduct = {
  id: string
  /** display name in Arabic / English (same string for vendor products) */
  nameAr: string
  nameEn: string
  category: NormalizedCategory
  /** raw category label as stored (vendor free-form or catalog value) */
  rawCategory: string
  brand?: string
  shopId: string
  shopName: string
  city?: string
  price: number
  rating: number
  inStock: boolean
  /** live stock for vendor products; undefined = platform catalog */
  stock?: number
  contactTone?: string
  badge?: string
  imageUrl?: string
  source: "catalog" | "firestore"
  /** epoch ms for "newest" sorting (0 for static catalog items) */
  createdAtMs: number
}

export type CatalogI18nEntry = { name: string; brand?: string; shop?: string; city?: string }

export type CatalogI18n = Record<string, CatalogI18nEntry | undefined>

export type FirestoreProductInput = {
  id: string
  name?: string
  price?: number
  category?: string
  stock?: number
  imageUrl?: string
  shopId?: string
  shopName?: string
  city?: string
  createdAt?: { seconds?: number } | null
}

// ---------------------------------------------------------------------------
// Arabic text normalization
// ---------------------------------------------------------------------------

/** Normalize Arabic + Latin text for matching: strip diacritics/tatweel,
 *  unify alef/ya/ta-marbuta variants, lowercase, collapse whitespace. */
export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "") // tashkeel + tatweel
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/\s+/g, " ")
    .trim()
}

// ---------------------------------------------------------------------------
// Category mapping
// ---------------------------------------------------------------------------

const CATEGORY_MAP: Record<string, NormalizedCategory> = {
  eyeglasses: "eyeglasses",
  eyewear: "eyeglasses",
  glasses: "eyeglasses",
  sunglasses: "sunglasses",
  contacts: "contacts",
  lenses: "contacts",
  "contact lenses": "contacts",
  accessories: "accessories",
  accessory: "accessories",
}

export function normalizeCategory(raw: string | undefined): NormalizedCategory {
  return CATEGORY_MAP[normalizeText(raw ?? "")] ?? "eyeglasses"
}

export const CATEGORY_SLUGS: NormalizedCategory[] = ["eyeglasses", "sunglasses", "contacts", "accessories"]

export function isCategorySlug(slug: string): slug is NormalizedCategory {
  return (CATEGORY_SLUGS as string[]).includes(slug)
}

// ---------------------------------------------------------------------------
// Index building
// ---------------------------------------------------------------------------

export function buildSearchIndex(
  catalogProducts: CustomerProduct[],
  i18nAr: CatalogI18n,
  i18nEn: CatalogI18n,
  firestoreProducts: FirestoreProductInput[] = [],
): SearchableProduct[] {
  const catalog: SearchableProduct[] = catalogProducts.map((product) => {
    const ar = i18nAr[product.key]
    const en = i18nEn[product.key]
    const brand = en?.brand && en.brand !== "Unknown" ? en.brand : undefined
    return {
      id: product.id,
      nameAr: ar?.name ?? product.key,
      nameEn: en?.name ?? ar?.name ?? product.key,
      category: normalizeCategory(product.category),
      rawCategory: product.category,
      brand,
      shopId: "nazarat-direct",
      shopName: ar?.shop ?? en?.shop ?? "NazaratJO",
      city: ar?.city ?? en?.city,
      price: product.price,
      rating: product.rating,
      inStock: true,
      contactTone: product.contactTone,
      badge: product.badge,
      imageUrl: product.imageUrl,
      source: "catalog",
      createdAtMs: 0,
    }
  })

  const dynamic: SearchableProduct[] = firestoreProducts
    .filter((p) => typeof p.id === "string" && typeof p.name === "string" && typeof p.price === "number" && p.price > 0)
    .map((p) => ({
      id: p.id as string,
      nameAr: String(p.name),
      nameEn: String(p.name),
      category: normalizeCategory(p.category),
      rawCategory: String(p.category ?? "eyewear"),
      shopId: String(p.shopId ?? "unknown"),
      shopName: String(p.shopName ?? "Vendor"),
      city: p.city ? String(p.city) : undefined,
      price: Number(p.price),
      rating: 0,
      inStock: Number(p.stock ?? 0) > 0,
      stock: typeof p.stock === "number" ? p.stock : undefined,
      imageUrl: p.imageUrl ? String(p.imageUrl) : undefined,
      source: "firestore" as const,
      createdAtMs: (p.createdAt?.seconds ?? 0) * 1000,
    }))

  return [...catalog, ...dynamic]
}

// ---------------------------------------------------------------------------
// Filters
// ---------------------------------------------------------------------------

export type SearchSort = "relevance" | "price-asc" | "price-desc" | "rating" | "newest"

export const SEARCH_SORTS: SearchSort[] = ["relevance", "price-asc", "price-desc", "rating", "newest"]

export type SearchFilters = {
  q: string
  categories: string[]
  brands: string[]
  shops: string[]
  cities: string[]
  tones: string[]
  minPrice?: number
  maxPrice?: number
  inStockOnly: boolean
  minRating: number
  sort: SearchSort
  page: number
  perPage: number
}

export const DEFAULT_FILTERS: SearchFilters = {
  q: "",
  categories: [],
  brands: [],
  shops: [],
  cities: [],
  tones: [],
  minPrice: undefined,
  maxPrice: undefined,
  inStockOnly: false,
  minRating: 0,
  sort: "relevance",
  page: 1,
  perPage: 24,
}

function csvParam(params: URLSearchParams, key: string): string[] {
  const raw = params.get(key)
  if (!raw) return []
  return raw
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean)
}

function numParam(params: URLSearchParams, key: string): number | undefined {
  const raw = params.get(key)
  if (raw === null || raw === "") return undefined
  const value = Number.parseFloat(raw)
  return Number.isFinite(value) && value >= 0 ? value : undefined
}

export function parseSearchFilters(params: URLSearchParams): SearchFilters {
  const sortRaw = params.get("sort") ?? "relevance"
  const sort = (SEARCH_SORTS as string[]).includes(sortRaw) ? (sortRaw as SearchSort) : "relevance"
  const page = Math.max(1, Number.parseInt(params.get("page") ?? "1", 10) || 1)
  const rating = numParam(params, "minRating") ?? 0

  return {
    q: (params.get("q") ?? "").slice(0, 100),
    categories: csvParam(params, "category"),
    brands: csvParam(params, "brand"),
    shops: csvParam(params, "shop"),
    cities: csvParam(params, "city"),
    tones: csvParam(params, "tone"),
    minPrice: numParam(params, "minPrice"),
    maxPrice: numParam(params, "maxPrice"),
    inStockOnly: params.get("inStock") === "1",
    minRating: Math.min(5, Math.max(0, rating)),
    sort,
    page,
    perPage: DEFAULT_FILTERS.perPage,
  }
}

export function filtersToQuery(filters: SearchFilters): URLSearchParams {
  const params = new URLSearchParams()
  if (filters.q) params.set("q", filters.q)
  if (filters.categories.length) params.set("category", filters.categories.join(","))
  if (filters.brands.length) params.set("brand", filters.brands.join(","))
  if (filters.shops.length) params.set("shop", filters.shops.join(","))
  if (filters.cities.length) params.set("city", filters.cities.join(","))
  if (filters.tones.length) params.set("tone", filters.tones.join(","))
  if (filters.minPrice !== undefined) params.set("minPrice", String(filters.minPrice))
  if (filters.maxPrice !== undefined) params.set("maxPrice", String(filters.maxPrice))
  if (filters.inStockOnly) params.set("inStock", "1")
  if (filters.minRating > 0) params.set("minRating", String(filters.minRating))
  if (filters.sort !== "relevance") params.set("sort", filters.sort)
  if (filters.page > 1) params.set("page", String(filters.page))
  return params
}

// ---------------------------------------------------------------------------
// Matching + scoring
// ---------------------------------------------------------------------------

/** Relevance score of a product against the free-text query (0 = no match). */
export function scoreProduct(product: SearchableProduct, query: string): number {
  const q = normalizeText(query)
  if (!q) return 1 // empty query matches everything equally

  const nameAr = normalizeText(product.nameAr)
  const nameEn = normalizeText(product.nameEn)
  const brand = product.brand ? normalizeText(product.brand) : ""
  const shop = normalizeText(product.shopName)

  let score = 0
  if (nameAr === q || nameEn === q) score += 10
  if (nameAr.startsWith(q) || nameEn.startsWith(q)) score += 6
  if (nameAr.includes(q) || nameEn.includes(q)) score += 4
  if (brand && (brand === q || brand.startsWith(q))) score += 3
  if (brand && brand.includes(q)) score += 2
  if (shop.includes(q)) score += 1

  // word-level fallback (long Arabic names, singular/plural morphology)
  if (score === 0) {
    const words = q.split(" ").filter((w) => w.length >= 2)
    const haystack = `${nameAr} ${nameEn} ${brand} ${shop}`
    if (words.length > 0) {
      const haystackWords = haystack.split(" ").filter(Boolean)
      const hits = words.filter((word) =>
        haystackWords.some(
          (h) =>
            h.includes(word) ||
            // Arabic morphology: عدسة/عدسات، نظارة/نظارات share a stem prefix
            (word.length >= 3 && h.slice(0, word.length - 1) === word.slice(0, word.length - 1)),
        ),
      ).length
      if (hits === words.length) score += 2
      else if (hits > 0) score += hits / words.length
    }
  }

  return score
}

export type FacetKey = "categories" | "brands" | "shops" | "cities" | "tones"

const FACET_KEYS: FacetKey[] = ["categories", "brands", "shops", "cities", "tones"]

function facetValue(product: SearchableProduct, facet: FacetKey): string | undefined {
  switch (facet) {
    case "categories":
      return product.category
    case "brands":
      return product.brand
    case "shops":
      return product.shopName
    case "cities":
      return product.city
    case "tones":
      return product.contactTone
  }
}

function matchesNonFacet(product: SearchableProduct, filters: SearchFilters): boolean {
  if (filters.inStockOnly && !product.inStock) return false
  if (filters.minPrice !== undefined && product.price < filters.minPrice) return false
  if (filters.maxPrice !== undefined && product.price > filters.maxPrice) return false
  if (filters.minRating > 0 && product.rating < filters.minRating) return false
  if (filters.q && scoreProduct(product, filters.q) === 0) return false
  return true
}

function matchesFacet(product: SearchableProduct, filters: SearchFilters, skip?: FacetKey): boolean {
  for (const facet of FACET_KEYS) {
    if (facet === skip) continue
    const selected = filters[facet]
    if (!selected.length) continue
    const value = facetValue(product, facet)
    if (!value || !selected.includes(value)) return false
  }
  return true
}

export type FacetOption = { value: string; count: number }
export type Facets = Record<FacetKey, FacetOption[]>

/** Disjunctive facet counts: each facet is counted over the result set
 *  filtered by everything EXCEPT that facet (standard e-commerce behavior). */
export function computeFacets(products: SearchableProduct[], filters: SearchFilters): Facets {
  const facets = {} as Facets
  for (const facet of FACET_KEYS) {
    const counts = new Map<string, number>()
    for (const product of products) {
      if (!matchesNonFacet(product, filters)) continue
      if (!matchesFacet(product, filters, facet)) continue
      const value = facetValue(product, facet)
      if (!value) continue
      counts.set(value, (counts.get(value) ?? 0) + 1)
    }
    facets[facet] = [...counts.entries()]
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
  }
  return facets
}

export function priceBounds(products: SearchableProduct[]): { min: number; max: number } {
  if (products.length === 0) return { min: 0, max: 0 }
  const prices = products.map((p) => p.price)
  return { min: Math.min(...prices), max: Math.max(...prices) }
}

export type SearchResult = {
  items: SearchableProduct[]
  total: number
  page: number
  pageCount: number
}

export function searchProducts(products: SearchableProduct[], filters: SearchFilters): SearchResult {
  const filtered = products.filter(
    (p) => matchesNonFacet(p, filters) && matchesFacet(p, filters),
  )

  const sorted = [...filtered]
  switch (filters.sort) {
    case "price-asc":
      sorted.sort((a, b) => a.price - b.price)
      break
    case "price-desc":
      sorted.sort((a, b) => b.price - a.price)
      break
    case "rating":
      sorted.sort((a, b) => b.rating - a.rating || a.price - b.price)
      break
    case "newest":
      sorted.sort((a, b) => b.createdAtMs - a.createdAtMs)
      break
    default: {
      const query = filters.q
      sorted.sort((a, b) => {
        const diff = scoreProduct(b, query) - scoreProduct(a, query)
        if (diff !== 0) return diff
        return b.rating - a.rating
      })
    }
  }

  const pageCount = Math.max(1, Math.ceil(sorted.length / filters.perPage))
  const page = Math.min(filters.page, pageCount)
  const start = (page - 1) * filters.perPage

  return {
    items: sorted.slice(start, start + filters.perPage),
    total: sorted.length,
    page,
    pageCount,
  }
}

// ---------------------------------------------------------------------------
// Autocomplete suggestions
// ---------------------------------------------------------------------------

export type Suggestion = {
  id: string
  name: string
  price: number
  imageUrl?: string
  category: NormalizedCategory
  score: number
}

export function suggestProducts(
  products: SearchableProduct[],
  query: string,
  limit = 6,
  lang: "ar" | "en" = "ar",
): Suggestion[] {
  const q = query.trim()
  if (q.length < 2) return []

  return products
    .map((product) => ({
      product,
      score: scoreProduct(product, q),
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.product.price - b.product.price)
    .slice(0, limit)
    .map(({ product, score }) => ({
      id: product.id,
      name: lang === "ar" ? product.nameAr : product.nameEn,
      price: product.price,
      imageUrl: product.imageUrl,
      category: product.category,
      score,
    }))
}
