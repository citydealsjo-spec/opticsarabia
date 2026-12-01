import { NextResponse } from "next/server"
import { FieldValue } from "firebase-admin/firestore"
import { getAdminDb, requireAdmin } from "@/lib/admin-db"
import { ASSIGNABLE_ROLES, type UserRole } from "@/lib/roles"

/**
 * ADMIN: change a user's role.
 *
 * Source of truth for admin identity is the admins/{uid} registry; the
 * `users.role` field is kept in sync here, server-side only (the Firestore
 * rules never let a client write role "admin").
 *
 * Guards: caller must be a platform admin, cannot change their own role,
 * and the last remaining admin can never be demoted.
 */
export async function POST(request: Request) {
  const guard = await requireAdmin(request)
  if (!guard.ok) return NextResponse.json({ success: false, error: guard.error }, { status: guard.status })

  let body: { targetUid?: unknown; newRole?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON body." }, { status: 400 })
  }
  const targetUid = typeof body.targetUid === "string" ? body.targetUid.trim() : ""
  const newRole = body.newRole as UserRole
  if (!targetUid || !ASSIGNABLE_ROLES.includes(newRole)) {
    return NextResponse.json({ success: false, error: "Invalid request parameters." }, { status: 400 })
  }
  if (targetUid === guard.uid) {
    return NextResponse.json(
      { success: false, error: "You cannot change your own role. Ask another admin." },
      { status: 400 },
    )
  }

  try {
    const db = getAdminDb()
    const userRef = db.doc(`users/${targetUid}`)
    const adminRef = db.doc(`admins/${targetUid}`)

    const [userSnap, adminSnap] = await Promise.all([userRef.get(), adminRef.get()])
    if (!userSnap.exists) {
      return NextResponse.json({ success: false, error: "User not found." }, { status: 404 })
    }

    if (adminSnap.exists && newRole !== "admin") {
      // Demotion — never leave the platform without an admin.
      const admins = await db.collection("admins").limit(2).get()
      if (admins.size <= 1) {
        return NextResponse.json(
          { success: false, error: "Cannot demote the last remaining admin." },
          { status: 400 },
        )
      }
    }

    const batch = db.batch()
    const update: Record<string, FirebaseFirestore.FieldValue | string> = { role: newRole, updatedAt: FieldValue.serverTimestamp() }
    if (newRole === "shop" || newRole === "wholesaler") {
      update.businessType = newRole === "wholesaler" ? "wholesale" : "retail"
    }
    if (newRole === "admin") {
      // Keep the vendor/buyer business data; only the display role mirrors admin.
      batch.set(adminRef, { grantedAt: FieldValue.serverTimestamp(), grantedBy: guard.uid }, { merge: true })
    } else if (adminSnap.exists) {
      batch.delete(adminRef)
    }
    batch.update(userRef, update)
    await batch.commit()

    return NextResponse.json({ success: true, role: newRole })
  } catch (error) {
    console.error("[admin/users/role] failed:", error instanceof Error ? error.stack : error)
    return NextResponse.json({ success: false, error: "Internal server error." }, { status: 500 })
  }
}

