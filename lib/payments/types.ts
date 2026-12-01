/**
 * Payment gateway abstraction.
 *
 * The storefront currency is JOD and the reference implementation is Tap
 * Payments (https://tap.company) which operates in Jordan and supports JOD.
 * The interface is intentionally provider-agnostic so another gateway
 * (HyperPay, PayTabs, Moyasar, ...) can be added by implementing it.
 */

/** Charge lifecycle from the platform's point of view. */
export type ChargeStatus =
  | "initiated"
  | "in_progress"
  | "captured"
  | "failed"
  | "cancelled"
  | "voided"
  | "unknown"

export type CreateChargeInput = {
  /** Platform reference (cartGroupId) — echoed back by the gateway. */
  reference: string
  amount: number
  currency: string
  customer: {
    name: string
    email?: string
    phone?: string
  }
  /** Where the customer is redirected after paying (GET). */
  redirectUrl: string
  /** Server-to-server webhook (POST) URL. */
  postUrl: string
  description?: string
  /** Hosted checkout page language. */
  language?: "ar" | "en"
}

export type CreateChargeResult = {
  chargeId: string
  status: string
  /** Hosted payment page the customer must be sent to. */
  paymentUrl: string
}

export type ChargeDetails = {
  chargeId: string
  status: ChargeStatus
  amount: number
  currency: string
  reference: string
  /** ISO timestamp or epoch string of the transaction creation, if any. */
  created?: string
  raw: unknown
}

export type CreateRefundInput = {
  chargeId: string
  amount: number
  currency: string
  reason: string
  reference: string
  postUrl?: string
}

export type RefundResult = {
  refundId: string
  status: string
}

/**
 * The fields Tap concatenates into the callback hashstring.
 * See https://developers.tap.company/docs/webhook
 */
export type CallbackHashFields = {
  id: string
  amount: string
  currency: string
  gateway_reference: string
  payment_reference: string
  status: string
  created: string
}

export interface PaymentGateway {
  readonly id: string
  createCharge(input: CreateChargeInput): Promise<CreateChargeResult>
  getCharge(chargeId: string): Promise<ChargeDetails>
  createRefund(input: CreateRefundInput): Promise<RefundResult>
  /** Verify the HMAC signature of a gateway callback payload. */
  verifyCallbackHash(fields: CallbackHashFields, hashstring: string): boolean
}
