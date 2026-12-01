/**
 * Product variants (for vendor/Firestore products).
 *
 * A product may carry `variants: ProductVariant[]`. When it does, the
 * variant list is authoritative: customers must pick one, its stock gates
 * the sale and its priceDelta adjusts the product price. Variant lines are
 * identified in carts/orders by the composite id `productId::variantId`.
 */

export type ProductVariant = {
  id: string
  labelAr: string
  labelEn: string
  /** JOD added to (or subtracted from) the base product price. */
  priceDelta: number
  stock: number
  /** Optional swatch color, CSS hex. */
  colorHex?: string
}

export const MAX_VARIANTS_PER_PRODUCT = 20
const VARIANT_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/
const LABEL_MAX = 60
const DELTA_MIN = -10_000
const DELTA_MAX = 10_000
const STOCK_MAX = 100_000

/** Split a cart/order line id into its product and optional variant part. */
export function parseLineId(
  lineId: string,
): { productId: string; variantId?: string } {
  const idx = lineId.indexOf("::")
  if (idx === -1) return { productId: lineId }
  const productId = lineId.slice(0, idx)
  const variantId = lineId.slice(idx + 2)
  if (!productId || !variantId) return { productId: lineId }
  return { productId, variantId }
}

/** Composite cart/order line id for a variant selection. */
export function makeLineId(productId: string, variantId: string): string {
  return `${productId}::${variantId}`
}

/**
 * Sanitize a variants array coming from an untrusted Firestore document.
 * Invalid entries are dropped (never throw — a broken variant must not take
 * a whole product offline).
 */
export function normalizeVariants(raw: unknown): ProductVariant[] {
  if (!Array.isArray(raw)) return []
  const out: ProductVariant[] = []
  for (const entry of raw.slice(0, MAX_VARIANTS_PER_PRODUCT)) {
    if (!entry || typeof entry !== "object") continue
    const v = entry as Record<string, unknown>
    const id = typeof v.id === "string" && VARIANT_ID_RE.test(v.id) ? v.id : null
    const labelAr = typeof v.labelAr === "string" ? v.labelAr.trim().slice(0, LABEL_MAX) : ""
    const labelEn = typeof v.labelEn === "string" ? v.labelEn.trim().slice(0, LABEL_MAX) : ""
    if (!id || (!labelAr && !labelEn)) continue
    const priceDeltaRaw = typeof v.priceDelta === "number" ? v.priceDelta : 0
    const priceDelta = Math.min(DELTA_MAX, Math.max(DELTA_MIN, Math.round(priceDeltaRaw * 100) / 100))
    const stockRaw = typeof v.stock === "number" ? v.stock : 0
    const stock = Math.min(STOCK_MAX, Math.max(0, Math.floor(stockRaw)))
    const colorHex =
      typeof v.colorHex === "string" && /^#[0-9a-fA-F]{3,8}$/.test(v.colorHex) ? v.colorHex : undefined
    out.push({
      id,
      labelAr: labelAr || labelEn,
      labelEn: labelEn || labelAr,
      priceDelta,
      stock,
      ...(colorHex ? { colorHex } : {}),
    })
  }
  return out
}

export type VariantProductLike = {
  price?: unknown
  variants?: unknown
  name?: unknown
}

/**
 * Resolve the authoritative line price + stock for a cart line.
 * Returns null when the product/variant does not exist.
 */
export function resolveLine(
  product: VariantProductLike,
  variantId: string | undefined,
): { price: number; stock: number | null; name: string; variant: ProductVariant | null } | null {
  const price = typeof product.price === "number" && Number.isFinite(product.price) ? product.price : null
  if (price === null) return null
  const name = typeof product.name === "string" && product.name ? product.name : "Product"
  const variants = normalizeVariants(product.variants)

  if (variants.length === 0) {
    // Plain product — variant lines are invalid against it; stock stays the
    // caller's concern (the product document's own `stock` field).
    if (variantId) return null
    return { price, stock: null, name, variant: null }
  }

  if (!variantId) return null // variant products require a selection
  const variant = variants.find((v) => v.id === variantId)
  if (!variant) return null
  return {
    price: Math.max(0, Math.round((price + variant.priceDelta) * 100) / 100),
    stock: variant.stock,
    name: `${name} — ${variant.labelEn}`,
    variant,
  }
}
