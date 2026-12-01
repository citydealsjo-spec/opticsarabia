/**
 * Client-side analytics for GA4 and Meta Pixel.
 *
 * Both integrations are OFF by default and only activate when the build-time
 * environment provides `NEXT_PUBLIC_GA4_ID` / `NEXT_PUBLIC_META_PIXEL_ID`
 * (see components/analytics.tsx, which loads the vendor scripts). Every
 * helper below degrades to a no-op when the scripts are absent, so the app
 * runs cleanly in local development and in the EU/consent-less demos.
 */

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
    fbq?: (...args: unknown[]) => void
  }
}

export const GA4_ID = process.env.NEXT_PUBLIC_GA4_ID?.trim() ?? ""
export const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim() ?? ""

/** Dispatch a GA4 event (and a Meta custom event) with arbitrary parameters. */
export function trackEvent(name: string, params?: Record<string, unknown>): void {
  if (typeof window === "undefined") return
  try {
    window.gtag?.("event", name, params ?? {})
  } catch {
    /* analytics must never break the app */
  }
  try {
    window.fbq?.("trackCustom", name, params ?? {})
  } catch {
    /* ignore */
  }
}

/** Fire a Meta standard event alongside its GA4 counterpart. */
function trackStandard(metaEvent: string, gaEvent: string, params: Record<string, unknown>): void {
  if (typeof window === "undefined") return
  try {
    window.gtag?.("event", gaEvent, params)
  } catch {
    /* ignore */
  }
  try {
    window.fbq?.("track", metaEvent, params)
  } catch {
    /* ignore */
  }
}

export type AnalyticsItem = {
  id: string
  name: string
  price: number
  quantity?: number
  category?: string
}

function gaItems(items: AnalyticsItem[]) {
  return items.map((i) => ({
    item_id: i.id,
    item_name: i.name,
    price: i.price,
    quantity: i.quantity ?? 1,
    item_category: i.category,
  }))
}

function metaContents(items: AnalyticsItem[]) {
  return items.map((i) => ({
    id: i.id,
    item_price: i.price,
    quantity: i.quantity ?? 1,
  }))
}

/** Product detail viewed. */
export function trackViewItem(item: AnalyticsItem): void {
  trackStandard("ViewContent", "view_item", {
    currency: "JOD",
    value: item.price,
    content_ids: [item.id],
    content_type: "product",
    contents: metaContents([item]),
    items: gaItems([item]),
  })
}

/** Item added to the cart. */
export function trackAddToCart(item: AnalyticsItem): void {
  trackStandard("AddToCart", "add_to_cart", {
    currency: "JOD",
    value: item.price * (item.quantity ?? 1),
    content_ids: [item.id],
    content_type: "product",
    contents: metaContents([item]),
    items: gaItems([item]),
  })
}

/** Checkout form submitted (COD or card). */
export function trackBeginCheckout(value: number, items: AnalyticsItem[]): void {
  trackStandard("InitiateCheckout", "begin_checkout", {
    currency: "JOD",
    value,
    contents: metaContents(items),
    items: gaItems(items),
  })
}

/** Payment confirmed for a cart (fires once per cartGroupId). */
export function trackPurchase(transactionId: string, value: number, items: AnalyticsItem[]): void {
  trackStandard("Purchase", "purchase", {
    currency: "JOD",
    value,
    transaction_id: transactionId,
    contents: metaContents(items),
    items: gaItems(items),
  })
}
