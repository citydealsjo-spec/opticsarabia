import { z } from "zod"
import { GOVERNORATE_KEYS } from "@/lib/shipping"
import { prescriptionSchema, type PrescriptionInput } from "@/lib/prescription"

/**
 * Shared, framework-independent checkout logic.
 * Used by the /api/checkout route (server) and covered by unit tests.
 * Keep this file free of Next.js / Firebase imports so it stays testable.
 */

/** Shop id reserved for platform-operated (static catalog) products. */
export const STATIC_SHOP_ID = "nazarat-direct"

/** Canonical order lifecycle. Keep in sync with firestore.rules + dashboards.
 *  (Card orders start as `pending_payment`; the webhook moves them to
 *  `confirmed` when the charge is captured. That state is server-only.) */
export const ORDER_STATUSES = [
  "pending",
  "pending_payment",
  "confirmed",
  "shipped",
  "out_for_delivery",
  "delivered",
  "cancelled",
] as const
export type OrderStatus = (typeof ORDER_STATUSES)[number]

/** Payment methods. COD requires a verified phone (OTP token). */
export const PAYMENT_METHODS = ["cod", "card"] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

/** Max units of a single product per order. */
export const MAX_QTY_PER_ITEM = 20
/** Max distinct line items per order. */
export const MAX_ITEMS_PER_ORDER = 50

const idSchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  // Plain product ids, or composite variant lines `productId::variantId`
  .regex(/^[a-zA-Z0-9_-]+(::[a-zA-Z0-9_-]+)?$/, "ids must be alphanumeric")

export const checkoutItemSchema = z.object({
  id: idSchema,
  quantity: z
    .number()
    .int()
    .min(1, "quantity must be at least 1")
    .max(MAX_QTY_PER_ITEM, `quantity is limited to ${MAX_QTY_PER_ITEM} per item`),
  shopId: idSchema,
  /** Client-supplied name/price are accepted but NEVER trusted server-side. */
  name: z.string().max(200).optional(),
  price: z.number().nonnegative().optional(),
  /** Prescription lens details for prescription-enabled products. */
  prescription: prescriptionSchema.optional(),
})

export const checkoutFormSchema = z.object({
  name: z.string().trim().min(2, "name is too short").max(100),
  phone: z
    .string()
    .trim()
    .min(7, "phone is too short")
    .max(20)
    .regex(/^[+\d][\d\s()-]+$/, "phone contains invalid characters"),
  address: z.string().trim().min(5, "address is too short").max(300),
})

export const checkoutBodySchema = z.object({
  items: z
    .array(checkoutItemSchema)
    .min(1, "cart is empty")
    .max(MAX_ITEMS_PER_ORDER, `orders are limited to ${MAX_ITEMS_PER_ORDER} items`),
  formData: checkoutFormSchema,
  buyerId: z.string().max(128).optional(),
  buyerEmail: z.string().trim().email().max(200).optional().or(z.literal("")),
  paymentMethod: z.enum(PAYMENT_METHODS).default("cod"),
  /** Required when paymentMethod is "cod": signed proof of phone verification. */
  otpToken: z.string().max(512).optional(),
  /** Optional discount coupon code — normalized + re-validated server-side. */
  couponCode: z.string().max(40).optional(),
  /** Delivery governorate — drives the per-shop shipping fee. */
  governorate: z.enum(GOVERNORATE_KEYS),
  /** UI language, used for the payment page + transactional emails. */
  lang: z.enum(["ar", "en"]).default("ar"),
})

export type CheckoutItem = z.infer<typeof checkoutItemSchema>
export type CheckoutBody = z.infer<typeof checkoutBodySchema>
export type { PrescriptionInput }

/** Escape untrusted values before interpolating them into HTML emails. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

/**
 * Simple in-memory sliding-window rate limiter.
 * Note: per-instance only (fine for a single container / small serverless
 * footprint). For multi-instance deployments back this with Redis/Upstash.
 */
export class RateLimiter {
  private hits = new Map<string, number[]>()

  constructor(
    private readonly maxHits: number,
    private readonly windowMs: number,
  ) {}

  /** Returns true when the call is allowed. */
  allow(key: string, now = Date.now()): boolean {
    const windowStart = now - this.windowMs
    const timestamps = (this.hits.get(key) ?? []).filter((ts) => ts > windowStart)

    if (timestamps.length >= this.maxHits) {
      this.hits.set(key, timestamps)
      return false
    }

    timestamps.push(now)
    this.hits.set(key, timestamps)
    return true
  }

  /** Drop stale keys; call periodically to keep memory bounded. */
  cleanup(now = Date.now()): void {
    const windowStart = now - this.windowMs
    for (const [key, timestamps] of this.hits) {
      const alive = timestamps.filter((ts) => ts > windowStart)
      if (alive.length === 0) {
        this.hits.delete(key)
      } else {
        this.hits.set(key, alive)
      }
    }
  }
}

/** Format money consistently (JOD is the storefront currency). */
export function formatMoney(amount: number): string {
  return `${amount.toFixed(2)} JOD`
}
