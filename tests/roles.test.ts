import { describe, it, expect } from "vitest"
import {
  accessAreaFor,
  canAccess,
  homeFor,
  isVendorRole,
  normalizeRole,
  roleForBusinessType,
} from "@/lib/roles"
import { parseServiceAccount } from "@/lib/admin-db"

describe("role routing", () => {
  it("admin registry wins over the profile role", () => {
    expect(homeFor({ isAdmin: true, role: "buyer" })).toBe("/admin/dashboard")
    expect(homeFor({ isAdmin: true, role: "shop" })).toBe("/admin/dashboard")
  })

  it("never treats users.role === 'admin' as admin without the registry", () => {
    expect(accessAreaFor({ isAdmin: false, role: "admin" })).toBe("buyer")
    expect(canAccess("admin", { isAdmin: false, role: "admin" })).toBe(false)
  })

  it("routes shops and wholesalers to the vendor dashboard", () => {
    expect(homeFor({ isAdmin: false, role: "shop" })).toBe("/vendor/dashboard")
    expect(homeFor({ isAdmin: false, role: "wholesaler" })).toBe("/vendor/dashboard")
  })

  it("routes buyers and unknown roles to /account", () => {
    expect(homeFor({ isAdmin: false, role: "buyer" })).toBe("/account")
    expect(homeFor({ isAdmin: false, role: undefined })).toBe("/account")
    expect(normalizeRole("hacker")).toBe("buyer")
  })

  it("maps business type to vendor role", () => {
    expect(roleForBusinessType("retail")).toBe("shop")
    expect(roleForBusinessType("wholesale")).toBe("wholesaler")
    expect(isVendorRole("wholesaler")).toBe(true)
    expect(isVendorRole("buyer")).toBe(false)
  })

  it("vendor area is closed to customers, open to vendors", () => {
    expect(canAccess("vendor", { isAdmin: false, role: "buyer" })).toBe(false)
    expect(canAccess("vendor", { isAdmin: false, role: "shop" })).toBe(true)
  })
})

describe("parseServiceAccount", () => {
  const json = JSON.stringify({ project_id: "p", client_email: "a@b.c", private_key: "k\\nl" })
  it("accepts raw JSON (as documented in .env.example)", () => {
    expect(parseServiceAccount(json)).toMatchObject({ project_id: "p" })
  })
  it("accepts base64-encoded JSON", () => {
    expect(parseServiceAccount(Buffer.from(json).toString("base64"))).toMatchObject({ project_id: "p" })
  })
  it("rejects garbage with a clear error", () => {
    expect(() => parseServiceAccount("not json")).toThrow(/FIREBASE_SERVICE_ACCOUNT/)
  })
})
