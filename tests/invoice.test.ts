import { describe, it, expect } from "vitest"
import {
  invoiceNumber,
  formatInvoiceDate,
  sellerDisplayName,
  orderDateMs,
} from "@/lib/invoice"

describe("invoiceNumber", () => {
  it("derives a stable, prefixed number from the order id", () => {
    expect(invoiceNumber("ab12cd34ef56")).toBe("NJ-AB12CD34")
    expect(invoiceNumber("ab12cd34ef56")).toBe(invoiceNumber("ab12cd34ef56"))
  })
  it("strips unsafe characters before formatting", () => {
    expect(invoiceNumber("or_der-12/xy")).toBe("NJ-ORDER12X")
  })
  it("never returns an empty suffix", () => {
    expect(invoiceNumber("///---")).toBe("NJ-00000000")
  })
})

describe("formatInvoiceDate", () => {
  const ms = Date.parse("2026-11-20T10:00:00Z")

  it("formats a long localized date", () => {
    const en = formatInvoiceDate(ms, "en")
    expect(en).toContain("2026")
    const ar = formatInvoiceDate(ms, "ar")
    expect(ar).toContain("٢٠٢٦")
  })
  it("returns a dash for unknown dates", () => {
    expect(formatInvoiceDate(null, "en")).toBe("—")
    expect(formatInvoiceDate(undefined, "en")).toBe("—")
    expect(formatInvoiceDate(Number.NaN, "en")).toBe("—")
  })
})

describe("sellerDisplayName", () => {
  it("brands the platform shop", () => {
    expect(sellerDisplayName("nazarat-direct", null)).toBe("NazaratJO Direct")
  })
  it("prefers the public storefront name", () => {
    expect(sellerDisplayName("shop_1", "Optic House")).toBe("Optic House")
    expect(sellerDisplayName("shop_1", "  ")).toBe("shop_1")
    expect(sellerDisplayName("shop_1", undefined)).toBe("shop_1")
  })
})

describe("orderDateMs", () => {
  it("maps Firestore timestamps to epoch ms", () => {
    expect(orderDateMs({ seconds: 100, nanoseconds: 0 })).toBe(100_000)
    expect(orderDateMs(null)).toBeNull()
    expect(orderDateMs({})).toBeNull()
  })
})
