/**
 * Order invoices — pure helpers.
 *
 * The invoice page (/invoice/[orderId]) renders a print-ready bilingual
 * invoice for one shop order. Only the buyer, the owning shop or a
 * platform admin can read the order (Firestore rules), so the page is
 * access-guarded by the database itself.
 */

export const INVOICE_PREFIX = "NJ"

/**
 * Deterministic, human-friendly invoice number derived from the order id
 * (stable across renders and re-prints — not a separate sequence).
 */
export function invoiceNumber(orderId: string): string {
  const clean = orderId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8).toUpperCase()
  return `${INVOICE_PREFIX}-${clean || "00000000"}`
}

/** Locale-aware long date for the invoice header ("—" when unknown). */
export function formatInvoiceDate(ms: number | null | undefined, lang: "ar" | "en"): string {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return "—"
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-JO" : "en-GB", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(ms))
}

/** Seller display name for an order's shop (public storefront name first). */
export function sellerDisplayName(
  shopId: string,
  storefrontName: string | null | undefined,
): string {
  if (shopId === "nazarat-direct") return "NazaratJO Direct"
  const name = typeof storefrontName === "string" ? storefrontName.trim() : ""
  return name || shopId
}

/** Order timestamp (Firestore {seconds, nanoseconds} object or null) → epoch ms. */
export function orderDateMs(
  createdAt: { seconds?: number; nanoseconds?: number } | null | undefined,
): number | null {
  if (typeof createdAt?.seconds === "number") return createdAt.seconds * 1000
  return null
}
