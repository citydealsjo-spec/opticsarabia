import { describe, it, expect } from "vitest"
import {
  prescriptionSchema,
  formatPrescriptionSummary,
  prescriptionRows,
  normalizePrescription,
} from "@/lib/prescription"

const validDetails = {
  od: { sphere: -2.5, cylinder: -1, axis: 90 },
  os: { sphere: 0, cylinder: 0, axis: 0 },
}

describe("prescriptionSchema", () => {
  it("accepts complete details", () => {
    const parsed = prescriptionSchema.safeParse({ mode: "details", details: validDetails })
    expect(parsed.success).toBe(true)
  })
  it("accepts the contact-later mode without any numbers", () => {
    expect(prescriptionSchema.safeParse({ mode: "contact" }).success).toBe(true)
  })
  it("rejects out-of-range values", () => {
    const bad = [
      { sphere: 31, cylinder: 0, axis: 90 },
      { sphere: -31, cylinder: 0, axis: 90 },
      { sphere: 0, cylinder: 0, axis: 181 },
      { sphere: 0, cylinder: 0, axis: -1 },
      { sphere: 0, cylinder: 0, axis: 90.5 },
      { sphere: Number.NaN, cylinder: 0, axis: 90 },
    ]
    for (const eye of bad) {
      const parsed = prescriptionSchema.safeParse({
        mode: "details",
        details: { od: eye, os: validDetails.os },
      })
      expect(parsed.success).toBe(false)
    }
  })
  it("rejects a bogus mode", () => {
    expect(prescriptionSchema.safeParse({ mode: "email" }).success).toBe(false)
  })
  it("bounds the notes length", () => {
    const parsed = prescriptionSchema.safeParse({
      mode: "details",
      details: { ...validDetails, notes: "x".repeat(301) },
    })
    expect(parsed.success).toBe(false)
  })
  it("bounds the pd range", () => {
    expect(
      prescriptionSchema.safeParse({ mode: "details", details: { ...validDetails, pd: 62 } })
        .success,
    ).toBe(true)
    expect(
      prescriptionSchema.safeParse({ mode: "details", details: { ...validDetails, pd: 95 } })
        .success,
    ).toBe(false)
  })
})

describe("formatPrescriptionSummary", () => {
  it("formats a compact single-line summary", () => {
    expect(
      formatPrescriptionSummary({
        mode: "details",
        details: { ...validDetails, pd: 62, notes: "bifocal" },
      }),
    ).toBe("OD -2.50/-1.00×90 · OS 0.00/0.00×0 · PD 62 · “bifocal”")
  })
  it("marks the contact-later mode", () => {
    expect(formatPrescriptionSummary({ mode: "contact" })).toBe("contact-later")
  })
})

describe("prescriptionRows", () => {
  it("returns structured rows for details", () => {
    const rows = prescriptionRows({ mode: "details", details: validDetails })
    expect(rows).toHaveLength(2)
    expect(rows[0]).toEqual({ label: "OD (right)", value: "SPH -2.50 / CYL -1.00 × 90" })
  })
  it("describes the contact-later mode", () => {
    const rows = prescriptionRows({ mode: "contact" })
    expect(rows).toHaveLength(1)
    expect(rows[0].value).toContain("later")
  })
})

describe("normalizePrescription", () => {
  it("round-trips a valid input", () => {
    const input = { mode: "details" as const, details: validDetails }
    expect(normalizePrescription(input)).toEqual(input)
  })
  it("returns null for junk instead of throwing", () => {
    expect(normalizePrescription(null)).toBeNull()
    expect(normalizePrescription("od -2.5")).toBeNull()
    expect(normalizePrescription({ mode: "details", details: { od: "left" } })).toBeNull()
  })
})
