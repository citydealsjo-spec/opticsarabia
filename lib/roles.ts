/**
 * Pure role/routing logic — no Firebase imports so it is trivially testable
 * and safe to use from both client components and server routes.
 *
 * Identity model (single source of truth per concern):
 *  - Platform admin  → a document at admins/{uid}   (NEVER users.role)
 *  - Customer/vendor → users/{uid}.role in buyer | shop | wholesaler
 *  - Suspension      → users/{uid}.status === "suspended"
 *
 * `users.role === "admin"` is kept only as a display mirror written by the
 * server when an admin grants rights; it grants nothing on its own.
 */

export type UserRole = "buyer" | "shop" | "wholesaler" | "admin"

export const VENDOR_ROLES = ["shop", "wholesaler"] as const

export function isVendorRole(role: unknown): role is "shop" | "wholesaler" {
  return role === "shop" || role === "wholesaler"
}

export function normalizeRole(role: unknown): UserRole {
  return role === "admin" || role === "shop" || role === "wholesaler" ? role : "buyer"
}

/** Vendor role implied by the registration choice. */
export function roleForBusinessType(businessType: "retail" | "wholesale"): "shop" | "wholesaler" {
  return businessType === "wholesale" ? "wholesaler" : "shop"
}

export type AccessArea = "admin" | "vendor" | "buyer"

/**
 * Which area a signed-in user belongs to.
 * Admin registry membership wins over everything; otherwise the profile role.
 */
export function accessAreaFor(params: { isAdmin: boolean; role: unknown }): AccessArea {
  if (params.isAdmin) return "admin"
  if (isVendorRole(params.role)) return "vendor"
  return "buyer"
}

/** Where a user lands after signing in. */
export function homeFor(params: { isAdmin: boolean; role: unknown }): string {
  const area = accessAreaFor(params)
  if (area === "admin") return "/admin/dashboard"
  if (area === "vendor") return "/vendor/dashboard"
  return "/account"
}

/** May this user open the given area? (Admins may open every area they own.) */
export function canAccess(
  area: AccessArea,
  params: { isAdmin: boolean; role: unknown },
): boolean {
  if (area === "admin") return params.isAdmin
  if (area === "vendor") return isVendorRole(params.role)
  return true // any signed-in user may use the customer area
}

/** Role changes an admin may request through /api/admin/users/role. */
export const ASSIGNABLE_ROLES: readonly UserRole[] = ["buyer", "shop", "wholesaler", "admin"]
