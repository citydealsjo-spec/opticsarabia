import { describe, it, expect } from "vitest"
import {
  generateOtpCode,
  hashOtpCode,
  isValidPhone,
  isOtpExpired,
  nextOtpRequestWindow,
  normalizePhone,
  otpAttemptsExhausted,
  otpRequestAllowed,
  signOtpToken,
  verifyOtpToken,
  OTP_LENGTH,
  OTP_MAX_ATTEMPTS,
  OTP_REQUEST_WINDOW_MS,
} from "@/lib/otp"

const SECRET = "test-secret"

describe("normalizePhone", () => {
  it("converts Jordan local formats to +962", () => {
    expect(normalizePhone("0790000000")).toBe("+962790000000")
    expect(normalizePhone("962790000000")).toBe("+962790000000")
    expect(normalizePhone("+962 79 000 0000")).toBe("+962790000000")
  })
  it("keeps other international numbers as-is", () => {
    expect(normalizePhone("+14155551234")).toBe("+14155551234")
  })
  it("strips formatting characters", () => {
    expect(normalizePhone("+962(79)000-0000")).toBe("+962790000000")
  })
})

describe("isValidPhone", () => {
  it("accepts Jordan numbers in all common formats", () => {
    expect(isValidPhone("0791234567")).toBe(true)
    expect(isValidPhone("+962791234567")).toBe(true)
    expect(isValidPhone("962791234567")).toBe(true)
  })
  it("rejects garbage", () => {
    expect(isValidPhone("12345")).toBe(false)
    expect(isValidPhone("abc")).toBe(false)
    expect(isValidPhone("")).toBe(false)
  })
})

describe("generateOtpCode", () => {
  it("produces zero-padded numeric codes of OTP_LENGTH", () => {
    for (let i = 0; i < 50; i++) {
      const code = generateOtpCode()
      expect(code).toMatch(new RegExp(`^\\d{${OTP_LENGTH}}$`))
    }
  })
})

describe("hashOtpCode", () => {
  it("is deterministic and phone-bound", () => {
    expect(hashOtpCode(SECRET, "+962790000000", "123456")).toBe(
      hashOtpCode(SECRET, "+962790000000", "123456"),
    )
    expect(hashOtpCode(SECRET, "+962790000000", "123456")).not.toBe(
      hashOtpCode(SECRET, "+962790000001", "123456"),
    )
  })
})

describe("OTP doc validators", () => {
  it("detects expiry", () => {
    const now = Date.now()
    expect(isOtpExpired({ expiresAt: now - 1 }, now)).toBe(true)
    expect(isOtpExpired({ expiresAt: now + 60000 }, now)).toBe(false)
  })

  it("enforces max attempts", () => {
    expect(otpAttemptsExhausted({ attempts: OTP_MAX_ATTEMPTS - 1 })).toBe(false)
    expect(otpAttemptsExhausted({ attempts: OTP_MAX_ATTEMPTS })).toBe(true)
  })

  it("rate-limits requests per window then resets", () => {
    const now = Date.now()
    const doc = { requestCount: 3, windowStart: now - 1000 }
    expect(otpRequestAllowed(doc, now)).toBe(false)
    // after the window passes, allowed again
    expect(otpRequestAllowed(doc, now + OTP_REQUEST_WINDOW_MS + 1)).toBe(true)
    // next window starts fresh with count 1
    expect(nextOtpRequestWindow(doc, now + OTP_REQUEST_WINDOW_MS + 1)).toEqual({
      requestCount: 1,
      windowStart: now + OTP_REQUEST_WINDOW_MS + 1,
    })
    // inside the window the counter increments
    expect(nextOtpRequestWindow(doc, now)).toEqual({ requestCount: 4, windowStart: doc.windowStart })
  })
})

describe("signOtpToken / verifyOtpToken", () => {
  it("round-trips a valid token", () => {
    const token = signOtpToken(SECRET, "0790000000", Date.now())
    expect(verifyOtpToken(SECRET, token, "+962790000000", Date.now())).toBe(true)
  })

  it("rejects a different phone", () => {
    const token = signOtpToken(SECRET, "+962790000000", Date.now())
    expect(verifyOtpToken(SECRET, token, "+962790000001", Date.now())).toBe(false)
  })

  it("rejects expired tokens", () => {
    const token = signOtpToken(SECRET, "+962790000000", Date.now())
    const future = Date.now() + 31 * 60 * 1000 // token TTL is 30 min
    expect(verifyOtpToken(SECRET, token, "+962790000000", future)).toBe(false)
  })

  it("rejects tampered payloads and wrong secrets", () => {
    const token = signOtpToken(SECRET, "+962790000000", Date.now())
    const parts = token.split(".")
    const tampered = `${Buffer.from("+962799999999.9999999999999").toString("base64url")}.${parts[1]}`
    expect(verifyOtpToken(SECRET, tampered, "+962790000000", Date.now())).toBe(false)
    expect(verifyOtpToken("other-secret", token, "+962790000000", Date.now())).toBe(false)
  })

  it("rejects malformed tokens", () => {
    expect(verifyOtpToken(SECRET, "garbage", "+962790000000", Date.now())).toBe(false)
    expect(verifyOtpToken(SECRET, "a.b.c.d", "+962790000000", Date.now())).toBe(false)
  })
})
