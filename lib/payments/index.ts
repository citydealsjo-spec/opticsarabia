/**
 * Gateway factory. Returns `null` when no gateway is configured, in which
 * case the storefront falls back to COD-only mode.
 */

import { TapGateway } from "./tap"
import type { PaymentGateway } from "./types"

export * from "./types"
export { TapGateway, computeTapHashString, normalizeTapStatus } from "./tap"

/** Returns the configured payment gateway, or null (COD-only mode). */
export function getPaymentGateway(): PaymentGateway | null {
  const secret = process.env.TAP_SECRET_KEY?.trim()
  if (!secret) return null

  const provider = (process.env.PAYMENT_PROVIDER ?? "tap").trim().toLowerCase()
  switch (provider) {
    case "tap":
      return new TapGateway(secret)
    default:
      console.warn(`[payments] Unknown PAYMENT_PROVIDER "${provider}" — payments disabled`)
      return null
  }
}

/** True when customers can pay online by card. */
export function isCardPaymentEnabled(): boolean {
  return getPaymentGateway() !== null
}

export const PAYMENT_CURRENCY = "JOD"
