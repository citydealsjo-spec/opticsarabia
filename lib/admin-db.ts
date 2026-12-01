/**
 * Server-side Firebase Admin helpers shared by ALL API routes.
 *
 * IMPORTANT
 *  - The client SDK talks to the database named in `firebase-applet-config.json`
 *    (firestoreDatabaseId), so the Admin SDK MUST target the same database —
 *    otherwise server-written documents would land in `(default)` where the
 *    client can never read them. `FIREBASE_DATABASE_ID` overrides it.
 *  - `FIREBASE_SERVICE_ACCOUNT` may be the raw service-account JSON (one line,
 *    as documented in .env.example) OR the same JSON base64-encoded. Both are
 *    accepted, so a deployment can never fail just because of the encoding.
 *  - There is exactly ONE Admin initialisation in the codebase (this file).
 */

import { initializeApp, getApps, getApp, cert, type ServiceAccount, type App } from "firebase-admin/app"
import { getFirestore, type Firestore } from "firebase-admin/firestore"
import { getAuth, type Auth } from "firebase-admin/auth"
import appletConfig from "../firebase-applet-config.json"

let cachedApp: App | null = null
let adminDb: Firestore | null = null
let adminAuth: Auth | null = null

/** Parse FIREBASE_SERVICE_ACCOUNT as raw JSON or base64 JSON. */
export function parseServiceAccount(raw: string): ServiceAccount {
  const trimmed = raw.trim()
  const candidates = [trimmed]
  try {
    candidates.push(Buffer.from(trimmed, "base64").toString("utf8"))
  } catch {
    /* not base64 — ignore */
  }
  for (const text of candidates) {
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>
      if (parsed && typeof parsed === "object") {
        // Vercel/.env round-trips sometimes turn newlines in the key into "\\n".
        if (typeof parsed.private_key === "string") {
          parsed.private_key = parsed.private_key.replace(/\\n/g, "\n")
        }
        return parsed as ServiceAccount
      }
    } catch {
      /* try next candidate */
    }
  }
  throw new Error(
    "FIREBASE_SERVICE_ACCOUNT is set but is neither valid JSON nor base64-encoded JSON.",
  )
}

function getAdminApp(): App {
  if (cachedApp) return cachedApp
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT
  if (!raw) {
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT is not configured. Add the service account JSON as an environment variable (see README).",
    )
  }
  cachedApp = getApps().length ? getApp() : initializeApp({ credential: cert(parseServiceAccount(raw)) })
  return cachedApp
}

export function getAdminDb(): Firestore {
  if (adminDb) return adminDb
  const databaseId =
    process.env.FIREBASE_DATABASE_ID?.trim() ||
    (appletConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
    "(default)"
  adminDb = getFirestore(getAdminApp(), databaseId)
  return adminDb
}

export function getAdminAuth(): Auth {
  if (adminAuth) return adminAuth
  adminAuth = getAuth(getAdminApp())
  return adminAuth
}

/**
 * Extract and verify a Firebase ID token from `Authorization: Bearer <token>`.
 * Returns the caller's uid, or null when the request is unauthenticated.
 */
export async function uidFromRequest(req: Request): Promise<string | null> {
  const header = req.headers.get("authorization") ?? ""
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : ""
  if (!token) return null
  try {
    const decoded = await getAdminAuth().verifyIdToken(token, true)
    return decoded.uid
  } catch (error) {
    console.error("[auth] ID token verification failed:", error instanceof Error ? error.message : error)
    return null
  }
}

/** True when the uid is a platform admin (admins/{uid} exists). */
export async function isPlatformAdmin(uid: string | null): Promise<boolean> {
  if (!uid) return false
  try {
    const snap = await getAdminDb().doc(`admins/${uid}`).get()
    return snap.exists
  } catch (error) {
    console.error("[auth] admin registry lookup failed:", error instanceof Error ? error.message : error)
    return false
  }
}

/** Signed-in vendor/admin guard for API routes. */
export async function requireVendorOrAdmin(
  req: Request,
): Promise<{ uid: string; admin: boolean } | null> {
  const uid = await uidFromRequest(req)
  if (!uid) return null
  const admin = await isPlatformAdmin(uid)
  return { uid, admin }
}

export type AdminGuardResult =
  | { ok: true; uid: string }
  | { ok: false; status: 401 | 403 | 503; error: string }

/**
 * Strict platform-admin guard. Distinguishes "not signed in" (401),
 * "signed in but not admin" (403) and "server not configured" (503) so the
 * UI can show an accurate message instead of a generic failure.
 */
export async function requireAdmin(req: Request): Promise<AdminGuardResult> {
  try {
    getAdminDb() // surfaces missing/invalid service account early
  } catch (error) {
    console.error("[auth] Admin SDK not configured:", error instanceof Error ? error.message : error)
    return { ok: false, status: 503, error: "Server is not configured (FIREBASE_SERVICE_ACCOUNT)." }
  }
  const uid = await uidFromRequest(req)
  if (!uid) return { ok: false, status: 401, error: "Sign in required." }
  if (!(await isPlatformAdmin(uid))) {
    return { ok: false, status: 403, error: "Admin access required." }
  }
  return { ok: true, uid }
}

/** Firestore Timestamp (ms) → epoch ms, tolerating missing fields. */
export function timestampMs(value: unknown): number | undefined {
  if (value && typeof value === "object" && "_seconds" in value) {
    const seconds = Number((value as { _seconds: unknown })._seconds)
    if (Number.isFinite(seconds)) return seconds * 1000
  }
  return undefined
}
