/**
 * Public vendor storefronts — pure helpers.
 *
 * A storefront is a small public document `shops/{uid}` (one per vendor,
 * keyed by the shop owner's uid) holding the slug, about text and WhatsApp
 * contact. The `/shop/[slug]` page resolves by slug first, then falls back
 * to the uid so uid-based links always work.
 *
 * Firestore security lives in firestore.rules; these helpers are shared by
 * the vendor dashboard (writer), the storefront page (reader) and tests.
 */

export const SHOP_ABOUT_MAX = 500
export const SHOP_NAME_MAX = 100
export const SHOP_CITY_MAX = 100
/** Storefront URLs: /shop/<slug> */
export const SHOP_SLUG_RE = /^[a-z0-9][a-z0-9-]{2,59}$/

export type ShopProfile = {
  /** URL slug — lowercase latin letters, digits and dashes. */
  slug: string
  name: string
  city: string
  /** Short marketing blurb shown on the storefront (bilingual by nature). */
  about?: string
  /** Contact number for the storefront WhatsApp button (E.164-ish). */
  whatsapp?: string
}

/**
 * Slugify a shop name into a URL-safe slug.
 * Arabic (or any non-latin) characters are dropped — when nothing usable
 * remains the caller should fall back to a uid-based slug.
 */
export function slugifyShopName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
}

/**
 * Build a slug for a shop. Uses the slugified name when it is long enough,
 * otherwise a deterministic uid-based slug (`shop-xxxxxxxx`).
 */
export function buildShopSlug(shopName: string, uid: string): string {
  const base = slugifyShopName(shopName)
  if (SHOP_SLUG_RE.test(base)) return base
  // uid fragments are sanitized: uids are alphanumeric, but never trust it.
  const uidFragment = uid.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8).toLowerCase() || "shop"
  return `shop-${uidFragment}`
}

/**
 * Resolve a slug collision: when the preferred slug is already taken by a
 * different shop, suffix a short uid fragment to keep it unique.
 */
export function disambiguateSlug(preferred: string, uid: string): string {
  const suffix = uid.slice(0, 6).toLowerCase()
  const head = preferred.slice(0, 48)
  return `${head}-${suffix}`.slice(0, 60)
}

/** Normalize a free-text about blurb (trimmed + bounded). */
export function normalizeAbout(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined
  const trimmed = raw.trim().slice(0, SHOP_ABOUT_MAX)
  return trimmed || undefined
}

/** Normalize a storefront WhatsApp number (digits, +, spaces, dashes). */
export function normalizeWhatsapp(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined
  const trimmed = raw.trim().slice(0, 20)
  return /^[+\d][\d\s()-]{6,19}$/.test(trimmed) ? trimmed : undefined
}

/** Validate a slug-shaped string. */
export function isValidShopSlug(slug: unknown): slug is string {
  return typeof slug === "string" && SHOP_SLUG_RE.test(slug)
}

/**
 * Sanitize a storefront document coming from Firestore (untrusted shape).
 * Returns null when the document is not a usable storefront.
 */
export function normalizeShopProfile(raw: Record<string, unknown> | undefined): ShopProfile | null {
  if (!raw) return null
  const slug = raw.slug
  const name = raw.name
  const city = raw.city
  if (!isValidShopSlug(slug)) return null
  if (typeof name !== "string" || !name.trim()) return null
  return {
    slug,
    name: name.trim().slice(0, SHOP_NAME_MAX),
    city: typeof city === "string" ? city.trim().slice(0, SHOP_CITY_MAX) : "",
    about: normalizeAbout(raw.about),
    whatsapp: normalizeWhatsapp(raw.whatsapp),
  }
}
