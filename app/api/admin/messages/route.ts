import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { FieldValue } from "firebase-admin/firestore"
import { getAdminDb, requireAdmin } from "@/lib/admin-db"

export const runtime = "nodejs"

// ---------------------------------------------------------------------------
// Admin inbox for contact messages. `contact_messages` is server-only
// (rules deny all client access) — this route is the single reader/writer,
// guarded by the admins/{uid} registry.
// ---------------------------------------------------------------------------

const patchSchema = z.object({
  id: z.string().min(1).max(128),
  status: z.enum(["new", "handled"]),
})

export async function GET(req: NextRequest) {
  const guard = await requireAdmin(req)
  if (!guard.ok) {
    return NextResponse.json({ success: false, error: guard.error }, { status: guard.status })
  }
  try {
    const db = getAdminDb()
    const snap = await db
      .collection("contact_messages")
      .orderBy("createdAt", "desc")
      .limit(200)
      .get()
    const messages = snap.docs.map((d) => {
      const data = d.data()
      return {
        id: d.id,
        name: String(data.name ?? ""),
        email: String(data.email ?? ""),
        topic: String(data.topic ?? "other"),
        orderId: data.orderId ? String(data.orderId) : null,
        message: String(data.message ?? ""),
        status: data.status === "handled" ? "handled" : "new",
        createdAtMs:
          data.createdAt && typeof data.createdAt.toMillis === "function"
            ? data.createdAt.toMillis()
            : null,
      }
    })
    return NextResponse.json({ success: true, messages })
  } catch (error) {
    console.error("[admin:messages] Failed to list:", error)
    return NextResponse.json({ success: false, error: "Failed to load messages." }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest) {
  const guard = await requireAdmin(req)
  if (!guard.ok) {
    return NextResponse.json({ success: false, error: guard.error }, { status: guard.status })
  }
  let body: z.infer<typeof patchSchema>
  try {
    body = patchSchema.parse(await req.json())
  } catch (error) {
    const message =
      error instanceof z.ZodError
        ? error.issues[0]?.message ?? "Invalid request"
        : "Invalid request body"
    return NextResponse.json({ success: false, error: message }, { status: 400 })
  }
  try {
    const db = getAdminDb()
    await db.doc(`contact_messages/${body.id}`).update({
      status: body.status,
      updatedAt: FieldValue.serverTimestamp(),
    })
    return NextResponse.json({ success: true, status: body.status })
  } catch (error) {
    console.error("[admin:messages] Failed to update:", error)
    return NextResponse.json({ success: false, error: "Failed to update." }, { status: 500 })
  }
}
