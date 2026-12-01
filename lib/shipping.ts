/**
 * Jordan shipping zones — pure helpers.
 *
 * Fees live in Firestore at `shipping_zones/{governorate}` (admin-editable
 * via /api/admin/shipping-zones). When a zone document is missing, the
 * built-in defaults below apply. Shipping is charged PER SHOP ORDER —
 * every vendor ships its own parcel — with an optional per-shop free-
 * shipping threshold.
 *
 * Commission policy: the ledger computes vendor commission on the goods
 * subtotal only; shipping fees pass through to the shipping vendor without
 * platform commission.
 */

export const GOVERNORATE_KEYS = [
  "amman",
  "irbid",
  "zarqa",
  "balqa",
  "mafraq",
  "jerash",
  "ajloun",
  "madaba",
  "karak",
  "tafilah",
  "maan",
  "aqaba",
] as const

export type Governorate = (typeof GOVERNORATE_KEYS)[number]

export type ShippingZone = {
  governorate: Governorate
  /** JOD per shop-order shipment. */
  fee: number
  /** Free shipping when a single shop order's goods subtotal reaches this (null = disabled). */
  freeAbove: number | null
}

/** Sensible starting points — admins override these per zone in Firestore. */
export const DEFAULT_SHIPPING_FEES: Record<Governorate, number> = {
  amman: 2.5,
  irbid: 3,
  zarqa: 2.5,
  balqa: 3,
  mafraq: 3.5,
  jerash: 3.5,
  ajloun: 3.5,
  madaba: 3,
  karak: 3.5,
  tafilah: 4,
  maan: 4.5,
  aqaba: 4.5,
}

export function isValidGovernorate(value: unknown): value is Governorate {
  return typeof value === "string" && (GOVERNORATE_KEYS as readonly string[]).includes(value)
}

/** Resolve a Firestore `shipping_zones/{gov}` document into a ShippingZone. */
export function resolveZone(raw: unknown, gov: Governorate): ShippingZone {
  const data = (raw ?? {}) as { fee?: unknown; freeAbove?: unknown }
  const fee = typeof data.fee === "number" && Number.isFinite(data.fee) && data.fee >= 0 && data.fee <= 50
    ? Math.round(data.fee * 100) / 100
    : DEFAULT_SHIPPING_FEES[gov]
  const freeAbove =
    typeof data.freeAbove === "number" && Number.isFinite(data.freeAbove) && data.freeAbove > 0
      ? Math.round(data.freeAbove * 100) / 100
      : null
  return { governorate: gov, fee, freeAbove }
}

/** Shipping fee for ONE shop order with the given goods subtotal. */
export function shippingFeeForZone(zone: ShippingZone, goodsSubtotal: number): number {
  if (zone.freeAbove !== null && goodsSubtotal >= zone.freeAbove) return 0
  return zone.fee
}

/** Cart preview: total shipping across N distinct shops, with per-shop thresholds. */
export function shippingPreview(
  zone: ShippingZone,
  shopSubtotals: number[],
): { feePerShop: number; shops: number; total: number } {
  const total = Math.round(
    shopSubtotals.reduce((sum, subtotal) => sum + shippingFeeForZone(zone, subtotal), 0) * 100,
  ) / 100
  return { feePerShop: zone.fee, shops: shopSubtotals.length, total }
}
