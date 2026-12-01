import { describe, it, expect } from "vitest"
import {
  slugifyShopName,
  buildShopSlug,
  disambiguateSlug,
  normalizeAbout,
  normalizeWhatsapp,
  isValidShopSlug,
  normalizeShopProfile,
} from "@/lib/shops"

describe("slugifyShopName", () => {
  it("slugifies latin names", () => {
    expect(slugifyShopName("  Optic House  ")).toBe("optic-house")
    expect(slugifyShopName("City Vision & Eye Center")).toBe("city-vision-eye-center")
    expect(slugifyShopName("Eye--Care__JO")).toBe("eye-care-jo")
  })
  it("drops Arabic characters entirely", () => {
    expect(slugifyShopName("بصريات المدينة")).toBe("")
  })
  it("falls back to latin fragments inside mixed names", () => {
    expect(slugifyShopName("بصريات Amman")).toBe("amman")
  })
  it("caps the length at 48", () => {
    expect(slugifyShopName("a".repeat(80))).toHaveLength(48)
  })
})

describe("buildShopSlug", () => {
  it("uses the slugified name when usable", () => {
    expect(buildShopSlug("Optic House", "uid123")).toBe("optic-house")
  })
  it("falls back to a uid-based slug for Arabic-only names", () => {
    expect(buildShopSlug("بصريات", "AbCdEf123456")).toBe("shop-abcdef12")
  })
  it("always produces a valid slug", () => {
    for (const name of ["بصريات المدينة", "a", "!!!", "شوب"]) {
      expect(isValidShopSlug(buildShopSlug(name, "uid-1_abcde"))).toBe(true)
    }
  })
})

describe("disambiguateSlug", () => {
  it("suffixes a uid fragment", () => {
    expect(disambiguateSlug("optic-house", "AbCdEf123456")).toBe("optic-house-abcdef")
  })
})

describe("normalizeAbout", () => {
  it("trims and bounds", () => {
    expect(normalizeAbout("  hello  ")).toBe("hello")
    expect(normalizeAbout("a".repeat(600))).toHaveLength(500)
    expect(normalizeAbout("   ")).toBeUndefined()
    expect(normalizeAbout(42)).toBeUndefined()
  })
})

describe("normalizeWhatsapp", () => {
  it("accepts E.164-ish numbers", () => {
    expect(normalizeWhatsapp("+962790000000")).toBe("+962790000000")
    expect(normalizeWhatsapp(" 079 000 0000 ")).toBe("079 000 0000")
  })
  it("rejects garbage", () => {
    expect(normalizeWhatsapp("call me")).toBeUndefined()
    expect(normalizeWhatsapp("")).toBeUndefined()
    expect(normalizeWhatsapp(null)).toBeUndefined()
  })
})

describe("normalizeShopProfile", () => {
  it("maps a well-formed document", () => {
    expect(
      normalizeShopProfile({
        slug: "optic-house",
        name: " Optic House ",
        city: "Amman",
        about: "  Trusted since 1998. ",
        whatsapp: "+962790000000",
      }),
    ).toEqual({
      slug: "optic-house",
      name: "Optic House",
      city: "Amman",
      about: "Trusted since 1998.",
      whatsapp: "+962790000000",
    })
  })
  it("returns null for unusable documents", () => {
    expect(normalizeShopProfile(undefined)).toBeNull()
    expect(normalizeShopProfile({ slug: "Not A Slug!", name: "x", city: "y" })).toBeNull()
    expect(normalizeShopProfile({ slug: "optic-house", name: "", city: "Amman" })).toBeNull()
  })
})
