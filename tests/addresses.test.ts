import { describe, it, expect } from "vitest"
import {
  MAX_ADDRESSES,
  sanitizeAddress,
  parseAddresses,
  upsertAddress,
  removeAddress,
  isValidPhoneLoose,
  type SavedAddress,
} from "@/lib/addresses"

const valid: SavedAddress = {
  id: "addr_1",
  label: "Home",
  name: "Ahmad Khalidi",
  phone: "+962 79 000 0000",
  governorate: "amman",
  addressLine: "Abdoun, Building 1, Flat 3",
}

describe("isValidPhoneLoose", () => {
  it("accepts local and international formats", () => {
    expect(isValidPhoneLoose("+962790000000")).toBe(true)
    expect(isValidPhoneLoose("0790000000")).toBe(true)
    expect(isValidPhoneLoose("+962 79 000 0000")).toBe(true)
  })
  it("rejects junk", () => {
    expect(isValidPhoneLoose("12345")).toBe(false)
    expect(isValidPhoneLoose("not a phone <script>")).toBe(false)
    expect(isValidPhoneLoose("call me maybe")).toBe(false)
  })
})

describe("sanitizeAddress", () => {
  it("normalizes a valid address", () => {
    expect(sanitizeAddress(valid)).toEqual(valid)
  })
  it("defaults the label and regenerates a missing id", () => {
    const result = sanitizeAddress({ ...valid, label: "   ", id: "" })
    expect(result?.label).toBe("Home")
    expect(result?.id).toMatch(/^addr_/)
  })
  it("rejects invalid entries", () => {
    expect(sanitizeAddress(null)).toBeNull()
    expect(sanitizeAddress("home")).toBeNull()
    expect(sanitizeAddress({ ...valid, name: "A" })).toBeNull()
    expect(sanitizeAddress({ ...valid, phone: "12345" })).toBeNull()
    expect(sanitizeAddress({ ...valid, governorate: "berlin" })).toBeNull()
    expect(sanitizeAddress({ ...valid, addressLine: "abc" })).toBeNull()
  })
})

describe("parseAddresses", () => {
  it("drops malformed entries and keeps the valid ones in order", () => {
    const parsed = parseAddresses([valid, "junk", { ...valid, id: "addr_2", label: "Work" }])
    expect(parsed.map((a) => a.id)).toEqual(["addr_1", "addr_2"])
  })
  it("caps the list at the maximum", () => {
    const many = Array.from({ length: MAX_ADDRESSES + 3 }, (_, i) => ({
      ...valid,
      id: `addr_${i}`,
    }))
    expect(parseAddresses(many)).toHaveLength(MAX_ADDRESSES)
  })
  it("handles non-array input", () => {
    expect(parseAddresses(undefined)).toEqual([])
    expect(parseAddresses({})).toEqual([])
  })
})

describe("upsertAddress", () => {
  const a: SavedAddress = { ...valid, id: "a" }
  const b: SavedAddress = { ...valid, id: "b", label: "Work" }

  it("appends new addresses", () => {
    expect(upsertAddress([a], b)).toHaveLength(2)
  })
  it("updates in place by id", () => {
    const next = { ...a, label: "Parents" }
    const result = upsertAddress([a, b], next)
    expect(result).toHaveLength(2)
    expect(result[0].label).toBe("Parents")
  })
  it("hard-caps the stored list", () => {
    const full = Array.from({ length: MAX_ADDRESSES }, (_, i) => ({
      ...valid,
      id: `addr_${i}`,
    }))
    expect(upsertAddress(full, { ...valid, id: "new_one" })).toHaveLength(MAX_ADDRESSES)
  })
})

describe("removeAddress", () => {
  it("removes by id and is a no-op for unknown ids", () => {
    const a: SavedAddress = { ...valid, id: "a" }
    const b: SavedAddress = { ...valid, id: "b" }
    expect(removeAddress([a, b], "a")).toEqual([b])
    expect(removeAddress([a], "nope")).toEqual([a])
  })
})
