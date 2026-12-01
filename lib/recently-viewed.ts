/**
 * Recently viewed products — pure helpers + a localStorage store.
 *
 * The list is per-browser (localStorage, no account needed): the product
 * page records views, the homepage shows the last few. Entries are kept
 * intentionally tiny (id, name, price, image, timestamp).
 */

import type { SearchableProduct } from "./search"

export const RECENTLY_VIEWED_KEY = "nazarat_recently_viewed"
export const RECENT_LIMIT = 12

export type RecentEntry = {
  id: string
  name: string
  nameEn?: string
  price: number
  imageUrl?: string
  /** epoch ms of the view */
  at: number
}

/** Safe-parse an unknown localStorage payload into valid, newest-first entries. */
export function parseRecentEntries(raw: unknown): RecentEntry[] {
  if (!Array.isArray(raw)) return []
  const byId = new Map<string, RecentEntry>()
  for (const item of raw) {
    const entry = sanitizeEntry(item)
    if (!entry) continue
    const existing = byId.get(entry.id)
    if (!existing || existing.at < entry.at) byId.set(entry.id, entry)
  }
  return [...byId.values()]
    .sort((a, b) => b.at - a.at)
    .slice(0, RECENT_LIMIT)
}

function sanitizeEntry(raw: unknown): RecentEntry | null {
  if (typeof raw !== "object" || raw === null) return null
  const data = raw as Record<string, unknown>
  const id = typeof data.id === "string" ? data.id.slice(0, 100) : ""
  const name = typeof data.name === "string" ? data.name.slice(0, 120) : ""
  const price = Number(data.price)
  const at = Number(data.at)
  if (!id || !name || !Number.isFinite(price) || price < 0) return null
  if (!Number.isFinite(at) || at <= 0) return null
  return {
    id,
    name,
    ...(typeof data.nameEn === "string" && data.nameEn ? { nameEn: data.nameEn.slice(0, 120) } : {}),
    price,
    ...(typeof data.imageUrl === "string" && data.imageUrl ? { imageUrl: data.imageUrl } : {}),
    at,
  }
}

/** Add (or re-position) one entry: newest first, de-duplicated by product id.
 *  Order-independent: the merged list is re-sorted by recency before the
 *  cap, so any input shape still yields a newest-first list. */
export function pushRecentEntry(entries: RecentEntry[], entry: RecentEntry): RecentEntry[] {
  const merged = [entry, ...entries.filter((existing) => existing.id !== entry.id)]
  return merged.sort((a, b) => b.at - a.at).slice(0, RECENT_LIMIT)
}

/** Build the entry recorded when a buyer opens a product page. */
export function entryFromProduct(
  product: Pick<SearchableProduct, "id" | "nameAr" | "nameEn" | "price" | "imageUrl">,
  now: number,
): RecentEntry {
  return {
    id: product.id,
    name: product.nameAr,
    ...(product.nameEn ? { nameEn: product.nameEn } : {}),
    price: product.price,
    ...(product.imageUrl ? { imageUrl: product.imageUrl } : {}),
    at: now,
  }
}

/** Read the list from localStorage (empty on failure/SSR). */
export function readRecentEntries(): RecentEntry[] {
  if (typeof window === "undefined") return []
  try {
    return parseRecentEntries(JSON.parse(window.localStorage.getItem(RECENTLY_VIEWED_KEY) ?? "null"))
  } catch {
    return []
  }
}

/** Record a product view in localStorage (silent on failure/SSR). */
export function recordRecentProduct(entry: RecentEntry): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(
      RECENTLY_VIEWED_KEY,
      JSON.stringify(pushRecentEntry(readRecentEntries(), entry)),
    )
  } catch {
    /* private mode / quota — the list just won't persist */
  }
}
