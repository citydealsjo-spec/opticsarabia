import { NextResponse } from "next/server"
import { FieldValue } from "firebase-admin/firestore"
import { getAdminAuth, getAdminDb, isPlatformAdmin, requireAdmin } from "@/lib/admin-db"

/**
 * ADMIN user control: suspend or reactivate an account.
 *
 * Enforcement points:
 *  - Firestore rules: suspended vendors lose all vendor write access.
 *  - /api/checkout: suspended buyers cannot place orders.
 *  - Here: refresh tokens are revoked so existing sessions re-validate quickly.
 */
export async function POST(request: Request) {
  const guard = await requireAdmin(request)
  if (!guard.ok) return NextResponse.json({ success: false, error: guard.error }, { status: guard.status })

  let body: { targetUid?: unknown; status?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON body." }, { status: 400 })
  }
  const targetUid = typeof body.targetUid === "string" ? body.targetUid.trim() : ""
  const status = body.status
  if (!targetUid || (status !== "active" && status !== "suspended")) {
    return NextResponse.json({ success: false, error: "Invalid request parameters." }, { status: 400 })
  }
  if (targetUid === guard.uid) {
    return NextResponse.json(
      { success: false, error: "You cannot change your own status." },
      { status: 400 },
    )
  }

  try {
    const ref = getAdminDb().doc(`users/${targetUid}`)
    const target = await ref.get()
    if (!target.exists) {
      return NextResponse.json({ success: false, error: "User not found." }, { status: 404 })
    }
    if (status === "suspended" && (target.data()?.role === "admin" || (await isPlatformAdmin(targetUid)))) {
      return NextResponse.json(
        { success: false, error: "Demote this user from admin before suspending them." },
        { status: 400 },
      )
    }

    await ref.update({ status, updatedAt: FieldValue.serverTimestamp() })
    if (status === "suspended") {
      try {
        await getAdminAuth().revokeRefreshTokens(targetUid)
      } catch (error) {
        // Non-fatal: the status flag already blocks checkout and vendor writes.
        console.warn("[admin/users/status] token revoke failed:", error instanceof Error ? error.message : error)
      }
    }
    return NextResponse.json({ success: true, status })
  } catch (error) {
    console.error("[admin/users/status] failed:", error instanceof Error ? error.stack : error)
    return NextResponse.json({ success: false, error: "Internal server error." }, { status: 500 })
  }
}
