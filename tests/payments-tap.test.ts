import { describe, it, expect } from "vitest"
import { createHmac } from "node:crypto"
import { computeTapHashString, normalizeTapStatus, splitPhone, hashesMatch } from "@/lib/payments/tap"

// Inert fixture value used only as HMAC input in these unit tests.
// Never put a real or documentation-sample gateway key here: GitHub push
// protection blocks commits that look like live/test payment secrets.
const SECRET = "tap-webhook-hmac-test-fixture-secret"

describe("computeTapHashString", () => {
  const fields = {
    id: "chg_TS012520220955Rr950709475",
    amount: "1",
    currency: "KWD",
    gateway_reference: "",
    payment_reference: "",
    status: "CAPTURED",
    created: "1662544525491",
  }

  it("matches the documented HMAC-SHA256 formula", () => {
    // Independent implementation of the documented formula:
    // 'x_id' + id + 'x_amount' + amount + ... signed with HMAC-SHA256.
    const toBeHashed =
      `x_id${fields.id}` +
      `x_amount${fields.amount}` +
      `x_currency${fields.currency}` +
      `x_gateway_reference${fields.gateway_reference}` +
      `x_payment_reference${fields.payment_reference}` +
      `x_status${fields.status}` +
      `x_created${fields.created}`
    const expected = createHmac("sha256", SECRET).update(toBeHashed, "utf8").digest("hex")
    expect(computeTapHashString(SECRET, fields)).toBe(expected)
  })

  it("changes completely when any field is tampered", () => {
    const original = computeTapHashString(SECRET, fields)
    const tampered = computeTapHashString(SECRET, { ...fields, amount: "999" })
    expect(tampered).not.toBe(original)
  })

  it("is secret-dependent", () => {
    const a = computeTapHashString(SECRET, fields)
    const b = computeTapHashString("sk_live_OTHER", fields)
    expect(a).not.toBe(b)
  })
})

describe("hashesMatch", () => {
  it("compares equal hex strings", () => {
    expect(hashesMatch("abc123", "abc123")).toBe(true)
  })
  it("rejects different lengths and values", () => {
    expect(hashesMatch("abc", "abcd")).toBe(false)
    expect(hashesMatch("abc", "abd")).toBe(false)
  })
})

describe("normalizeTapStatus", () => {
  it("maps known statuses", () => {
    expect(normalizeTapStatus("CAPTURED")).toBe("captured")
    expect(normalizeTapStatus("captured")).toBe("captured")
    expect(normalizeTapStatus("INITIATED")).toBe("initiated")
    expect(normalizeTapStatus("IN_PROGRESS")).toBe("in_progress")
    expect(normalizeTapStatus("FAILED")).toBe("failed")
    expect(normalizeTapStatus("DECLINED")).toBe("failed")
    expect(normalizeTapStatus("CANCELLED")).toBe("cancelled")
    expect(normalizeTapStatus("VOIDED")).toBe("voided")
  })
  it("unknown → unknown", () => {
    expect(normalizeTapStatus("SOMETHING")).toBe("unknown")
    expect(normalizeTapStatus(undefined)).toBe("unknown")
  })
})

describe("splitPhone", () => {
  it("splits E.164 numbers", () => {
    expect(splitPhone("+962790000000")).toEqual({ country_code: "962", number: "790000000" })
    expect(splitPhone("+14155551234")).toEqual({ country_code: "1", number: "4155551234" })
  })
  it("falls back to Jordan for bare local numbers", () => {
    expect(splitPhone("0790000000")).toEqual({ country_code: "962", number: "790000000" })
  })
})
