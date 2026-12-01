"use client"

import { auth } from "@/lib/firebase"

/**
 * Why this exists: every admin tab used to call `await res.json()` directly.
 * When the deployment (or a proxy) answers an /api route with an HTML page —
 * a 404 page, an error page, a static-hosting fallback — JSON.parse throws
 * the cryptic `Unexpected token '<', "<!DOCTYPE "...` and that raw text got
 * toasted to the admin. This helper reads the body as text first, parses
 * safely, and raises a TYPED error the UI maps to a clear bilingual message.
 */

export type AdminErrorCode =
  | "sign-in" // no Firebase session on the client
  | "forbidden" // signed in, but not in the admins/{uid} registry
  | "server-config" // FIREBASE_SERVICE_ACCOUNT missing/invalid on the server
  | "bad-response" // non-JSON (HTML) body — API layer not served
  | "network" // fetch itself failed (offline / DNS / refused)
  | "server" // API answered with success:false (validation, Firestore, ...)

export class AdminApiError extends Error {
  code: AdminErrorCode
  status: number
  /** Raw server error string (or body excerpt) for the console / details. */
  detail?: string

  constructor(code: AdminErrorCode, status: number, detail?: string) {
    super(code)
    this.name = "AdminApiError"
    this.code = code
    this.status = status
    this.detail = detail
  }
}

/**
 * Authenticated admin API call. Sends the caller's Firebase ID token and
 * returns the parsed JSON payload (`success:false` payloads throw).
 */
export async function adminFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const user = auth.currentUser
  if (!user) throw new AdminApiError("sign-in", 0)
  const token = await user.getIdToken()

  let res: Response
  try {
    res = await fetch(path, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init?.headers ?? {}),
      },
    })
  } catch {
    throw new AdminApiError("network", 0)
  }

  const raw = await res.text()
  let data: unknown
  try {
    data = JSON.parse(raw) as unknown
  } catch {
    // HTML (a 404/error page from static hosting or a proxy) instead of JSON.
    throw new AdminApiError("bad-response", res.status, raw.slice(0, 160))
  }

  const payload = data as { success?: boolean; error?: string }
  if (!res.ok || payload.success === false) {
    const code: AdminErrorCode =
      res.status === 401
        ? "sign-in"
        : res.status === 403
          ? "forbidden"
          : res.status === 503
            ? "server-config"
            : res.status === 404
              ? "bad-response"
              : "server"
    throw new AdminApiError(code, res.status, payload.error)
  }
  return data as T
}

/** The `errors` slice of the translations dict adminErrorText needs. */
export type AdminErrorTexts = {
  signIn: string
  forbidden: string
  serverConfig: string
  badResponse: string
  network: string
  generic: string
}

/** Map any thrown error to a localized, human-readable message. */
export function adminErrorText(error: unknown, texts: AdminErrorTexts): string {
  if (error instanceof AdminApiError) {
    switch (error.code) {
      case "sign-in":
        return texts.signIn
      case "forbidden":
        return texts.forbidden
      case "server-config":
        return texts.serverConfig
      case "bad-response":
        return texts.badResponse
      case "network":
        return texts.network
      default:
        // Surface the server's own message when it has one (e.g. validation).
        if (error.detail) return error.detail
        return texts.generic
    }
  }
  return error instanceof Error && error.message ? error.message : texts.generic
}
