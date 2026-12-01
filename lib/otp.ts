/**
 * Phone-verification (OTP) logic for Cash-on-Delivery orders.
 *
 * Pure functions only — no Next.js / Firebase imports — so everything here is
 * unit-testable. Persistence lives in app/api/otp/route.ts and the checkout
 * route consumes the signed token produced by `signOtpToken`.
 */

import { createHmac, randomInt, timingSafeEqual } from "node:crypto"

export const OTP_LENGTH = 6
/** How long the code itself is valid. */
export const OTP_TTL_MS = 10 * 60 * 1000
/** Wrong-code attempts allowed before the code is invalidated. */
export const OTP_MAX_ATTEMPTS = 5
/** How long a verified phone stays valid for checkout. */
export const OTP_TOKEN_TTL_MS = 30 * 60 * 1000
/** Max verification requests per phone per rolling window. */
export const OTP_MAX_REQUESTS_PER_WINDOW = 3
export const OTP_REQUEST_WINDOW_MS = 10 * 60 * 1000

/**
 * Normalize phone numbers to E.164-ish (+country…). Jordan-aware:
 *  07XXXXXXXX  → +9627XXXXXXXX
 *  9627XXXXXXX → +9627XXXXXXX
 */
export function normalizePhone(raw: string): string {
  let value = raw.trim().replace(/[\s\-().]/g, "")
  if (value.startsWith("00")) value = `+${value.slice(2)}`
  const jordanLocal = value.match(/^0(7\d{8})$/)
  if (jordanLocal) return `+962${jordanLocal[1]}`
  const jordanBare = value.match(/^962(7\d{8})$/)
  if (jordanBare) return `+962${jordanBare[1]}`
  if (value.startsWith("9627") && value.length === 12) return `+${value}`
  return value
}

/** Accept only plausible international numbers after normalization. */
export function isValidPhone(raw: string): boolean {
  return /^\+\d{8,15}$/.test(normalizePhone(raw))
}

/** Cryptographically random numeric code of OTP_LENGTH digits. */
export function generateOtpCode(): string {
  return String(randomInt(0, 10 ** OTP_LENGTH)).padStart(OTP_LENGTH, "0")
}

/** HMAC-SHA256 of the code, bound to the phone so codes cannot be replayed
 *  against a different number. */
export function hashOtpCode(secret: string, phone: string, code: string): string {
  return createHmac("sha256", secret).update(`${normalizePhone(phone)}:${code}`).digest("hex")
}

export function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  try {
    return timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"))
  } catch {
    return false
  }
}

// ---------------------------------------------------------------------------
// Firestore document state machine (pure validators)
// ---------------------------------------------------------------------------

export type OtpDoc = {
  codeHash: string
  expiresAt: number
  attempts: number
  consumed: boolean
  /** Set when the token has been used to place an order (single-use). */
  tokenUsed: boolean
  tokenHash?: string
  requestCount: number
  windowStart: number
  lastRequestedAt: number
}

export function isOtpExpired(doc: Pick<OtpDoc, "expiresAt">, now = Date.now()): boolean {
  return now >= doc.expiresAt
}

export function otpAttemptsExhausted(doc: Pick<OtpDoc, "attempts">): boolean {
  return doc.attempts >= OTP_MAX_ATTEMPTS
}

export function otpRequestAllowed(
  doc: Pick<OtpDoc, "requestCount" | "windowStart">,
  now = Date.now(),
): boolean {
  if (now - doc.windowStart >= OTP_REQUEST_WINDOW_MS) return true
  return doc.requestCount < OTP_MAX_REQUESTS_PER_WINDOW
}

export function nextOtpRequestWindow(
  doc: Pick<OtpDoc, "requestCount" | "windowStart">,
  now = Date.now(),
): {
  requestCount: number
  windowStart: number
} {
  if (now - doc.windowStart >= OTP_REQUEST_WINDOW_MS) return { requestCount: 1, windowStart: now }
  return { requestCount: doc.requestCount + 1, windowStart: doc.windowStart }
}

// ---------------------------------------------------------------------------
// Signed verification token (proof that a phone was verified)
// ---------------------------------------------------------------------------

function hmac(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload, "utf8").digest("base64url")
}

export function hashOtpToken(secret: string, token: string): string {
  return createHmac("sha256", secret).update(`token:${token}`).digest("hex")
}

/** Issue a token proving `phone` was verified, valid for OTP_TOKEN_TTL_MS. */
export function signOtpToken(secret: string, phone: string, now = Date.now()): string {
  const expiresAt = now + OTP_TOKEN_TTL_MS
  const payload = `${normalizePhone(phone)}.${expiresAt}`
  return `${Buffer.from(payload, "utf8").toString("base64url")}.${hmac(secret, payload)}`
}

/** Verify a token issued by `signOtpToken` for a specific phone. */
export function verifyOtpToken(
  secret: string,
  token: string,
  phone: string,
  now = Date.now(),
): boolean {
  const parts = token.split(".")
  if (parts.length !== 2) return false
  let payload: string
  try {
    payload = Buffer.from(parts[0], "base64url").toString("utf8")
  } catch {
    return false
  }
  const [tokenPhone, expiresAtRaw] = payload.split(".")
  const expiresAt = Number(expiresAtRaw)
  if (!tokenPhone || !Number.isFinite(expiresAt)) return false
  if (!safeEqualHex(hmac(secret, payload), parts[1])) return false
  if (now >= expiresAt) return false
  return tokenPhone === normalizePhone(phone)
}
