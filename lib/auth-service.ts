import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  sendPasswordResetEmail,
  fetchSignInMethodsForEmail,
} from "firebase/auth"
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp,
} from "firebase/firestore"
import { auth, db, googleProvider } from "@/lib/firebase"
import { notifyWelcomeEmail } from "@/lib/welcome-email"
import { homeFor, normalizeRole, roleForBusinessType, type UserRole } from "@/lib/roles"

export type { UserRole }

export interface UserProfile {
  uid: string
  email: string
  name: string
  role: UserRole
  phone?: string
  address?: string
  city?: string
  shopName?: string
  businessType?: "retail" | "wholesale"
  status?: "active" | "suspended" | "pending"
  createdAt?: unknown
  updatedAt?: unknown
}

/** Read a user's profile from Firestore. Returns null if not found. */
export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const snap = await getDoc(doc(db, "users", uid))
  if (!snap.exists()) return null
  const data = snap.data() as Partial<UserProfile>
  return {
    uid: snap.id,
    email: data.email ?? "",
    name: data.name ?? "",
    role: normalizeRole(data.role),
    phone: data.phone,
    address: data.address,
    city: data.city,
    shopName: data.shopName,
    businessType: data.businessType,
    status: data.status ?? "active",
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  }
}

/** True when a document exists in the admins/{uid} registry. */
export async function isAdminUser(uid: string): Promise<boolean> {
  const snap = await getDoc(doc(db, "admins", uid))
  return snap.exists()
}

/** Where a signed-in user belongs after login (profile role only). */
export function roleHome(role: UserRole | undefined): string {
  return homeFor({ isAdmin: false, role })
}

export interface AccessInfo {
  profile: UserProfile | null
  isAdmin: boolean
  /** Landing page for this identity (admin registry > vendor role > buyer). */
  home: string
}

/**
 * Ensure users/{uid} exists (legacy / Google / abandoned-registration
 * accounts get a buyer profile), then resolve the user's full access:
 * the admins/{uid} registry decides admin; the profile decides vendor/buyer.
 * Never throws for a missing profile; rethrows real Firestore errors.
 */
export async function resolveAccess(user: {
  uid: string
  email: string | null
  displayName: string | null
  getIdToken?: () => Promise<string>
}): Promise<AccessInfo & { isNewUser: boolean }> {
  let profile = await getUserProfile(user.uid)
  let isNewUser = false
  if (!profile) {
    await setDoc(doc(db, "users", user.uid), {
      email: user.email ?? "",
      name: user.displayName ?? "Customer",
      role: "buyer",
      status: "active",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
    profile = await getUserProfile(user.uid)
    isNewUser = true
  }
  let isAdmin = false
  try {
    isAdmin = await isAdminUser(user.uid)
  } catch (error) {
    // admins/{uid} is readable only by its owner; a failure here must not
    // lock a regular user out, but it must never be silent.
    console.error("[auth] admin registry check failed:", error)
  }
  return { profile, isAdmin, home: homeFor({ isAdmin, role: profile?.role }), isNewUser }
}

/** Best-effort server session cookie (optional server-side gating). */
export async function mintSessionCookie(user: { getIdToken: () => Promise<string> }): Promise<void> {
  try {
    const idToken = await user.getIdToken()
    await fetch("/api/auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken }),
    })
  } catch {
    /* optional — sign-in must never depend on it */
  }
}

/**
 * Upgrade the signed-in buyer to a vendor (shop / wholesaler) in place.
 * Used by /vendor/register for both brand-new and existing accounts.
 * Existing vendors are never silently converted (rules forbid it); the
 * caller should send them to their dashboard instead.
 */
export async function becomeVendor(
  user: { uid: string; email: string | null; displayName: string | null },
  params: {
    name: string
    phone: string
    shopName: string
    city: string
    address?: string
    businessType: "retail" | "wholesale"
  },
): Promise<{ isNewProfile: boolean; role: "shop" | "wholesaler" }> {
  const role = roleForBusinessType(params.businessType)
  const ref = doc(db, "users", user.uid)
  const snap = await getDoc(ref)
  const fields = {
    name: params.name.trim() || user.displayName || "Vendor",
    phone: params.phone.trim(),
    address: params.address?.trim() ?? "",
    shopName: params.shopName.trim(),
    city: params.city.trim(),
    businessType: params.businessType,
    role,
    updatedAt: serverTimestamp(),
  }
  if (snap.exists()) {
    const existingRole = normalizeRole(snap.data().role)
    if (existingRole !== "buyer") {
      throw Object.assign(new Error("account-already-upgraded"), { code: "app/already-vendor" })
    }
    await updateDoc(ref, fields)
    return { isNewProfile: false, role }
  }
  await setDoc(ref, {
    email: user.email ?? "",
    status: "active",
    createdAt: serverTimestamp(),
    ...fields,
  })
  return { isNewProfile: true, role }
}

/** Register a buyer (email + password). */
export async function registerBuyer(params: {
  email: string
  password: string
  name: string
  phone?: string
}) {
  const { email, password, name, phone } = params
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password)
  await updateProfile(cred.user, { displayName: name.trim() })
  await setDoc(doc(db, "users", cred.user.uid), {
    email: cred.user.email ?? email.trim(),
    name: name.trim(),
    role: "buyer",
    phone: phone?.trim() ?? "",
    status: "active",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  void notifyWelcomeEmail(cred.user, true)
  return { user: cred.user, profile: await getUserProfile(cred.user.uid) }
}

/**
 * Register a shop owner / wholesaler (email + password).
 * role stays "shop"; `businessType` distinguishes retail vs wholesale.
 */
export async function registerShopOwner(params: {
  email: string
  password: string
  name: string
  phone: string
  city: string
  address?: string
  shopName: string
  businessType: "retail" | "wholesale"
}) {
  const { email, password, name, phone, city, address, shopName, businessType } = params
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password)
  await updateProfile(cred.user, { displayName: name.trim() })

  const role = businessType === "wholesale" ? "wholesaler" : "shop"

  await setDoc(doc(db, "users", cred.user.uid), {
    email: cred.user.email ?? email.trim(),
    name: name.trim(),
    role,
    phone: phone.trim(),
    city: city.trim(),
    address: address?.trim() ?? "",
    shopName: shopName.trim(),
    businessType,
    status: "active",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  void notifyWelcomeEmail(cred.user, true)
  return { user: cred.user, profile: await getUserProfile(cred.user.uid) }
}

/** Sign in with email + password. Returns the profile + redirect target. */
export async function signInWithEmail(params: { email: string; password: string }) {
  const cred = await signInWithEmailAndPassword(auth, params.email.trim(), params.password)
  const access = await resolveAccess(cred.user)
  return { user: cred.user, profile: access.profile, isAdmin: access.isAdmin, redirectTo: access.home }
}

/**
 * Sign in with Google (OAuth). Auto-creates a buyer profile on
 * first sign-in. Returns the profile + redirect target.
 */
export async function signInWithGoogle() {
  const cred = await signInWithPopup(auth, googleProvider)
  const access = await resolveAccess(cred.user)
  void notifyWelcomeEmail(cred.user, access.isNewUser)
  return { user: cred.user, profile: access.profile, isAdmin: access.isAdmin, redirectTo: access.home }
}

/** Sign out. */
export async function signOut() {
  await firebaseSignOut(auth)
}

/** Send a password reset email. Never reveals whether the address exists. */
export async function resetPassword(email: string) {
  try {
    await sendPasswordResetEmail(auth, email.trim())
  } catch {
    /* swallow — do not leak account existence */
  }
}

/** Does an account already exist for this email? */
export async function emailExists(email: string): Promise<boolean> {
  try {
    const methods = await fetchSignInMethodsForEmail(auth, email.trim())
    return methods.length > 0
  } catch {
    return false
  }
}

/** Update profile fields for the signed-in user. */
export async function updateUserProfile(uid: string, data: Partial<UserProfile>) {
  // Privileged / immutable fields are never client-writable (rules enforce it
  // too) — strip them so a stray caller gets a clean write instead of a denial.
  const {
    uid: _uid,
    role: _role,
    status: _status,
    email: _email,
    createdAt: _createdAt,
    ...rest
  } = data
  void [_uid, _role, _status, _email, _createdAt]
  await updateDoc(doc(db, "users", uid), { ...rest, updatedAt: serverTimestamp() })
}

/*
 * Role changes, suspension and admin grants are SERVER-ONLY operations:
 *   POST /api/admin/users/role    (Admin SDK, admins/{uid} registry)
 *   POST /api/admin/users/status
 * Firestore rules deny these writes from the browser, so no client helpers
 * exist for them on purpose.
 */
