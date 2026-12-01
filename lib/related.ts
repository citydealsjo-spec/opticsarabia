/**
 * Related products — pure ranking over the unified search index.
 *
 * Same category first, then scored by what the buyer is most likely to
 * also want: the same shop, the same brand, the same city, a good rating
 * and live availability. In-stock items always rank ahead of sold-out
 * ones (a recommendation you can't buy is a dead end).
 */

import type { SearchableProduct } from "./search"

export type RelatedItem = {
  id: string
  nameAr: string
  nameEn: string
  price: number
  imageUrl?: string
  category: string
  shopName: string
  city?: string
  inStock: boolean
}

/** Deterministic relevance score of `candidate` for a viewed product. */
export function relatedScore(
  viewed: Pick<SearchableProduct, "id" | "category" | "brand" | "shopId" | "city">,
  candidate: SearchableProduct,
): number {
  if (candidate.id === viewed.id) return -1 // never recommend the product itself
  if (candidate.category !== viewed.category) return -1

  let score = 0
  if (candidate.shopId === viewed.shopId) score += 3 // same shop feels curated
  if (viewed.brand && candidate.brand && candidate.brand === viewed.brand) score += 2
  if (viewed.city && candidate.city && candidate.city === viewed.city) score += 1
  score += Math.max(0, candidate.rating) * 0.2 // rating is a light tiebreaker
  return score
}

/** Top related products for the product page (same category only). */
export function relatedProducts(
  all: SearchableProduct[],
  viewed: Pick<SearchableProduct, "id" | "category" | "brand" | "shopId" | "city">,
  limit = 4,
): RelatedItem[] {
  return all
    .map((product) => ({ product, score: relatedScore(viewed, product) }))
    .filter(({ score }) => score >= 0)
    // A sold-out recommendation is still useful context, but ranks last.
    .sort(
      (a, b) =>
        Number(b.product.inStock) - Number(a.product.inStock) ||
        b.score - a.score ||
        a.product.price - b.product.price,
    )
    .slice(0, Math.max(1, limit))
    .map(({ product }) => ({
      id: product.id,
      nameAr: product.nameAr,
      nameEn: product.nameEn,
      price: product.price,
      ...(product.imageUrl ? { imageUrl: product.imageUrl } : {}),
      category: product.category,
      shopName: product.shopName,
      ...(product.city ? { city: product.city } : {}),
      inStock: product.inStock,
    }))
}
