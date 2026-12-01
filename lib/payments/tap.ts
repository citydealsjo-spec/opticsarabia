/**
 * Tap Payments gateway implementation (REST v2).
 *
 * Docs:
 *  - Create a charge:  https://developers.tap.company/reference/create-a-charge
 *  - Webhook hashing:  https://developers.tap.company/docs/webhook
 *  - Refunds:          https://developers.tap.company/reference/create-a-refund
 *
 * The customer is redirected to Tap's hosted checkout page (source `src_all`),
 * so no card data ever touches this application (SAQ-A PCI scope).
 */

import { createHmac, timingSafeEqual } from "node:crypto"
import type {
  CallbackHashFields,
  ChargeDetails,
  ChargeStatus,
  CreateChargeInput,
  CreateChargeResult,
  CreateRefundInput,
  PaymentGateway,
  RefundResult,
} from "./types"

const TAP_API_BASE = "https://api.tap.company/v2"

/** Map Tap's raw status strings onto our normalized lifecycle. */
export function normalizeTapStatus(raw: string | undefined): ChargeStatus {
  switch ((raw ?? "").toUpperCase()) {
    case "CAPTURED":
      return "captured"
    case "INITIATED":
      return "initiated"
    case "IN_PROGRESS":
      return "in_progress"
    case "FAILED":
    case "DECLINED":
      return "failed"
    case "CANCELLED":
      return "cancelled"
    case "VOIDED":
      return "voided"
    default:
      return "unknown"
  }
}

/**
 * Build the exact string Tap hashes for callback verification:
 *   'x_id' + id + 'x_amount' + amount + 'x_currency' + currency +
 *   'x_gateway_reference' + gateway + 'x_payment_reference' + payment +
 *   'x_status' + status + 'x_created' + created
 * signed with HMAC-SHA256 using the secret API key.
 * Kept pure (secret injected) so it is unit-testable.
 */
export function computeTapHashString(secret: string, fields: CallbackHashFields): string {
  const toBeHashed =
    `x_id${fields.id}` +
    `x_amount${fields.amount}` +
    `x_currency${fields.currency}` +
    `x_gateway_reference${fields.gateway_reference}` +
    `x_payment_reference${fields.payment_reference}` +
    `x_status${fields.status}` +
    `x_created${fields.created}`
  return createHmac("sha256", secret).update(toBeHashed, "utf8").digest("hex")
}

/** Constant-time hex digest comparison. */
export function hashesMatch(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  try {
    return timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"))
  } catch {
    return false
  }
}

/**
 * Split a phone number into Tap's {country_code, number} shape.
 * Common MENA/international prefixes are recognized first so greedy
 * matching cannot steal digits from the country code (e.g. +962…).
 */
const COUNTRY_CODES_3 = new Set([
  "962", "963", "964", "965", "966", "967", "968", "971", "973", "974", "977",
  "20", "27", "33", "34", "39", "44", "49", "60", "61", "62", "63", "64", "66",
  "81", "82", "84", "86", "90", "91", "92", "94", "98", "234", "254", "255", "256",
])
const COUNTRY_CODES_1 = new Set(["1"])

export function splitPhone(phone: string): { country_code: string; number: string } {
  const normalized = phone.replace(/[\s()-]/g, "")
  if (normalized.startsWith("+")) {
    const digits = normalized.slice(1)
    for (const len of [3, 2, 1]) {
      const candidate = digits.slice(0, len)
      const rest = digits.slice(len)
      const known = COUNTRY_CODES_3.has(candidate) || COUNTRY_CODES_1.has(candidate)
      if (known && rest.length >= 7 && rest.length <= 12) {
        return { country_code: candidate, number: rest }
      }
    }
    // Unknown prefix: split after 3 digits at most.
    const match = digits.match(/^(\d{1,3})(\d{6,})$/)
    if (match) return { country_code: match[1], number: match[2] }
    return { country_code: "962", number: digits }
  }
  // No country code: assume Jordan and drop the leading 0.
  const local = normalized.replace(/^\+?962/, "").replace(/^0/, "")
  return { country_code: "962", number: local }
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || "Customer"
}
function lastName(name: string): string {
  const parts = name.trim().split(/\s+/)
  return parts.length > 1 ? parts[parts.length - 1] : "-"
}

type TapApiResponse = {
  id?: string
  status?: string
  amount?: number
  currency?: string
  transaction?: { url?: string; created?: string }
  reference?: { order?: string }
  metadata?: Record<string, string>
  response?: { code?: string; message?: string }
}

export class TapGateway implements PaymentGateway {
  readonly id = "tap"

  constructor(private readonly secretKey: string) {}

  private headers(language?: "ar" | "en"): Record<string, string> {
    return {
      Authorization: `Bearer ${this.secretKey}`,
      accept: "application/json",
      "content-type": "application/json",
      ...(language ? { lang_code: language } : {}),
    }
  }

  async createCharge(input: CreateChargeInput): Promise<CreateChargeResult> {
    const body = {
      amount: Number(input.amount.toFixed(3)), // JOD uses 3 decimal places
      currency: input.currency,
      customer_initiated: true,
      threeDSecure: true,
      save_card: false,
      description: input.description ?? `NazaratJO order ${input.reference}`,
      metadata: { udf1: input.reference },
      reference: { order: input.reference },
      customer: {
        first_name: firstName(input.customer.name),
        last_name: lastName(input.customer.name),
        ...(input.customer.email ? { email: input.customer.email } : {}),
        ...(input.customer.phone
          ? { phone: splitPhone(input.customer.phone) }
          : {}),
      },
      // `src_all` = all payment methods enabled on the merchant account,
      // rendered on Tap's hosted page (cards, local methods, Apple Pay...).
      source: { id: "src_all" },
      redirect: { url: input.redirectUrl },
      post: { url: input.postUrl },
    }

    const res = await fetch(`${TAP_API_BASE}/charges/`, {
      method: "POST",
      headers: this.headers(input.language),
      body: JSON.stringify(body),
    })

    const data = (await res.json().catch(() => ({}))) as TapApiResponse
    if (!res.ok || !data.id || !data.transaction?.url) {
      const detail = data.response?.message ?? `HTTP ${res.status}`
      throw new Error(`Tap charge creation failed: ${detail}`)
    }

    return {
      chargeId: data.id,
      status: data.status ?? "INITIATED",
      paymentUrl: data.transaction.url,
    }
  }

  async getCharge(chargeId: string): Promise<ChargeDetails> {
    const res = await fetch(`${TAP_API_BASE}/charges/${encodeURIComponent(chargeId)}`, {
      headers: this.headers(),
    })
    const data = (await res.json().catch(() => ({}))) as TapApiResponse
    if (!res.ok || !data.id) {
      throw new Error(`Tap charge lookup failed: HTTP ${res.status}`)
    }
    return {
      chargeId: data.id,
      status: normalizeTapStatus(data.status),
      amount: Number(data.amount ?? 0),
      currency: String(data.currency ?? ""),
      reference: String(data.metadata?.udf1 ?? data.reference?.order ?? ""),
      created: data.transaction?.created,
      raw: data,
    }
  }

  async createRefund(input: CreateRefundInput): Promise<RefundResult> {
    const body = {
      charge_id: input.chargeId,
      amount: Number(input.amount.toFixed(3)),
      currency: input.currency,
      reason: input.reason,
      metadata: { udf1: input.reference },
      reference: { order: input.reference },
      ...(input.postUrl ? { post: { url: input.postUrl } } : {}),
    }

    const res = await fetch(`${TAP_API_BASE}/refunds/`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify(body),
    })

    const data = (await res.json().catch(() => ({}))) as TapApiResponse
    if (!res.ok || !data.id) {
      const detail = data.response?.message ?? `HTTP ${res.status}`
      throw new Error(`Tap refund failed: ${detail}`)
    }
    return { refundId: data.id, status: data.status ?? "INITIATED" }
  }

  verifyCallbackHash(fields: CallbackHashFields, hashstring: string): boolean {
    const expected = computeTapHashString(this.secretKey, fields)
    return hashesMatch(expected, hashstring.trim().toLowerCase())
  }
}
