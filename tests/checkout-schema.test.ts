import { describe, it, expect } from "vitest"
import {
  checkoutBodySchema,
  escapeHtml,
  RateLimiter,
  formatMoney,
  MAX_QTY_PER_ITEM,
  MAX_ITEMS_PER_ORDER,
} from "@/lib/checkout-schema"

describe("escapeHtml", () => {
  it("escapes all HTML-special characters", () => {
    expect(escapeHtml(`<script>alert("x" + '</script>')&amp;</script>`)).toBe(
      "&lt;script&gt;alert(&quot;x&quot; + &#39;&lt;/script&gt;&#39;)&amp;amp;&lt;/script&gt;",
    )
  })

  it("leaves plain text untouched", () => {
    expect(escapeHtml("Ahmad Al-Khalidi +962 79 000 0000")).toBe(
      "Ahmad Al-Khalidi +962 79 000 0000",
    )
  })

  it("escapes Arabic text safely (no-op)", () => {
    expect(escapeHtml("عمان - شارع الملكة رانيا")).toBe("عمان - شارع الملكة رانيا")
  })

  it("blocks the classic injection payload", () => {
    const malicious = `Buyer<img src=x onerror=alert(1)>`
    expect(escapeHtml(malicious)).not.toContain("<img")
  })
})

describe("checkoutBodySchema", () => {
  const validBody = {
    items: [{ id: "prod_1", quantity: 2, shopId: "shop_abc" }],
    formData: { name: "Ahmad Khalidi", phone: "+962790000000", address: "Amman, Abdoun, Blg 1" },
    governorate: "amman",
    buyerId: "user_123",
    buyerEmail: "ahmad@example.com",
  }

  it("accepts a valid checkout payload", () => {
    const result = checkoutBodySchema.safeParse(validBody)
    expect(result.success).toBe(true)
  })

  it("rejects an unknown governorate", () => {
    const result = checkoutBodySchema.safeParse({ ...validBody, governorate: "berlin" })
    expect(result.success).toBe(false)
  })

  it("requires the governorate field", () => {
    const result = checkoutBodySchema.safeParse({
      items: validBody.items,
      formData: validBody.formData,
      buyerId: validBody.buyerId,
      buyerEmail: validBody.buyerEmail,
    })
    expect(result.success).toBe(false)
  })

  it("rejects an empty cart", () => {
    const result = checkoutBodySchema.safeParse({ ...validBody, items: [] })
    expect(result.success).toBe(false)
  })

  it("rejects item ids with unsafe characters", () => {
    const result = checkoutBodySchema.safeParse({
      ...validBody,
      items: [{ id: "../../etc/passwd", quantity: 1, shopId: "s" }],
    })
    expect(result.success).toBe(false)
  })

  it("rejects zero or negative quantities", () => {
    expect(
      checkoutBodySchema.safeParse({
        ...validBody,
        items: [{ id: "prod_1", quantity: 0, shopId: "shop_abc" }],
      }).success,
    ).toBe(false)
    expect(
      checkoutBodySchema.safeParse({
        ...validBody,
        items: [{ id: "prod_1", quantity: -3, shopId: "shop_abc" }],
      }).success,
    ).toBe(false)
  })

  it("rejects quantities above the per-item cap", () => {
    expect(
      checkoutBodySchema.safeParse({
        ...validBody,
        items: [{ id: "prod_1", quantity: MAX_QTY_PER_ITEM + 1, shopId: "shop_abc" }],
      }).success,
    ).toBe(false)
  })

  it("rejects carts above the item-count cap", () => {
    const items = Array.from({ length: MAX_ITEMS_PER_ORDER + 1 }, (_, i) => ({
      id: `prod_${i}`,
      quantity: 1,
      shopId: "shop_abc",
    }))
    expect(checkoutBodySchema.safeParse({ ...validBody, items }).success).toBe(false)
  })

  it("rejects a bad phone number", () => {
    const result = checkoutBodySchema.safeParse({
      ...validBody,
      formData: { ...validBody.formData, phone: "not a phone <script>" },
    })
    expect(result.success).toBe(false)
  })

  it("rejects a too-short address", () => {
    const result = checkoutBodySchema.safeParse({
      ...validBody,
      formData: { ...validBody.formData, address: "abc" },
    })
    expect(result.success).toBe(false)
  })

  it("allows guest checkout without buyerEmail/buyerId", () => {
    const result = checkoutBodySchema.safeParse({
      items: validBody.items,
      formData: validBody.formData,
      governorate: "amman",
    })
    expect(result.success).toBe(true)
  })

  it("rejects an invalid buyer email", () => {
    const result = checkoutBodySchema.safeParse({
      ...validBody,
      buyerEmail: "not-an-email",
    })
    expect(result.success).toBe(false)
  })
})

describe("RateLimiter", () => {
  it("allows up to max hits within the window", () => {
    const limiter = new RateLimiter(3, 60_000)
    expect(limiter.allow("ip1", 1000)).toBe(true)
    expect(limiter.allow("ip1", 2000)).toBe(true)
    expect(limiter.allow("ip1", 3000)).toBe(true)
  })

  it("blocks after exceeding the limit", () => {
    const limiter = new RateLimiter(2, 60_000)
    limiter.allow("ip1", 1000)
    limiter.allow("ip1", 2000)
    expect(limiter.allow("ip1", 3000)).toBe(false)
  })

  it("tracks keys independently", () => {
    const limiter = new RateLimiter(1, 60_000)
    expect(limiter.allow("ip1", 1000)).toBe(true)
    expect(limiter.allow("ip2", 1000)).toBe(true)
    expect(limiter.allow("ip1", 2000)).toBe(false)
  })

  it("forgives after the window passes", () => {
    const limiter = new RateLimiter(1, 10_000)
    expect(limiter.allow("ip1", 1000)).toBe(true)
    expect(limiter.allow("ip1", 5000)).toBe(false)
    expect(limiter.allow("ip1", 12_000)).toBe(true)
  })

  it("cleanup drops stale keys", () => {
    const limiter = new RateLimiter(1, 1000)
    limiter.allow("ip1", 100)
    limiter.cleanup(5000)
    expect(limiter.allow("ip1", 5100)).toBe(true)
  })
})

describe("formatMoney", () => {
  it("formats amounts with 2 decimals and the JOD suffix", () => {
    expect(formatMoney(12.5)).toBe("12.50 JOD")
    expect(formatMoney(0)).toBe("0.00 JOD")
    expect(formatMoney(1234.567)).toBe("1234.57 JOD")
  })
})

describe("checkoutBodySchema — payment fields", () => {
  const validBody = {
    items: [{ id: "prod_1", quantity: 2, shopId: "shop_abc" }],
    formData: { name: "Ahmad Khalidi", phone: "+962790000000", address: "Amman, Abdoun, Blg 1" },
    governorate: "amman",
  }

  it("defaults to COD without an otpToken", () => {
    const parsed = checkoutBodySchema.parse(validBody)
    expect(parsed.paymentMethod).toBe("cod")
    expect(parsed.otpToken).toBeUndefined()
    expect(parsed.lang).toBe("ar")
  })

  it("accepts card payments with an email", () => {
    const parsed = checkoutBodySchema.parse({
      ...validBody,
      buyerEmail: "ahmad@example.com",
      paymentMethod: "card",
      lang: "en",
    })
    expect(parsed.paymentMethod).toBe("card")
    expect(parsed.lang).toBe("en")
  })

  it("rejects unknown payment methods", () => {
    expect(() =>
      checkoutBodySchema.parse({ ...validBody, paymentMethod: "crypto" }),
    ).toThrow()
  })

  it("bounds the otpToken length", () => {
    expect(() =>
      checkoutBodySchema.parse({ ...validBody, otpToken: "x".repeat(600) }),
    ).toThrow()
    const parsed = checkoutBodySchema.parse({ ...validBody, otpToken: "tok.abc" })
    expect(parsed.otpToken).toBe("tok.abc")
  })
})

describe("checkout prescription passthrough", () => {
  const validBody = {
    items: [{ id: "prod_1", quantity: 2, shopId: "shop_abc" }],
    formData: { name: "Ahmad Khalidi", phone: "+962790000000", address: "Amman, Abdoun, Blg 1" },
    governorate: "amman",
    buyerId: "user_123",
    buyerEmail: "ahmad@example.com",
  }

  it("accepts a details prescription on an item", () => {
    const parsed = checkoutBodySchema.parse({
      ...validBody,
      items: [
        {
          id: "prod_1",
          quantity: 1,
          shopId: "shop_abc",
          prescription: {
            mode: "details",
            details: {
              od: { sphere: -2.5, cylinder: -1, axis: 90 },
              os: { sphere: 0, cylinder: 0, axis: 0 },
              pd: 62,
            },
          },
        },
      ],
    })
    expect(parsed.items[0].prescription?.mode).toBe("details")
  })

  it("accepts the contact-later mode", () => {
    const parsed = checkoutBodySchema.parse({
      ...validBody,
      items: [{ id: "prod_1", quantity: 1, shopId: "shop_abc", prescription: { mode: "contact" } }],
    })
    expect(parsed.items[0].prescription).toEqual({ mode: "contact" })
  })

  it("rejects invalid prescription values", () => {
    expect(() =>
      checkoutBodySchema.parse({
        ...validBody,
        items: [
          {
            id: "prod_1",
            quantity: 1,
            shopId: "shop_abc",
            prescription: {
              mode: "details",
              details: {
                od: { sphere: 99, cylinder: -1, axis: 90 },
                os: { sphere: 0, cylinder: 0, axis: 0 },
              },
            },
          },
        ],
      }),
    ).toThrow()
  })

  it("rejects unknown prescription modes", () => {
    expect(() =>
      checkoutBodySchema.parse({
        ...validBody,
        items: [
          { id: "prod_1", quantity: 1, shopId: "shop_abc", prescription: { mode: "email" } },
        ],
      }),
    ).toThrow()
  })

  it("keeps plain items working without a prescription", () => {
    const parsed = checkoutBodySchema.parse(validBody)
    expect(parsed.items[0].prescription).toBeUndefined()
  })
})
