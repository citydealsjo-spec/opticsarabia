import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { FieldValue } from "firebase-admin/firestore"
import { getAdminDb } from "@/lib/admin-db"
import { RateLimiter, escapeHtml } from "@/lib/checkout-schema"
import { sendEmail } from "@/lib/email"

export const runtime = "nodejs"

// ---------------------------------------------------------------------------
// Public contact form. Clients have NO direct Firestore access to
// `contact_messages` (rules deny everything) — every message flows through
// this zod-validated, rate-limited route.
// ---------------------------------------------------------------------------

const bodySchema = z.object({
  name: z.string().trim().min(2, "name is too short").max(100),
  email: z.string().trim().email("a valid email is required").max(200),
  topic: z.enum(["order", "selling", "wholesale", "other"]),
  /** Optional related order id, trimmed + length-bounded. */
  orderId: z
    .string()
    .trim()
    .max(128)
    .regex(/^[a-zA-Z0-9_-]*$/, "invalid order id")
    .optional()
    .or(z.literal("")),
  message: z.string().trim().min(10, "message is too short").max(2000),
  /** Honeypot — hidden field that humans never fill. */
  website: z.literal("").optional(),
})

/** 3 messages per 10 minutes per IP. */
const limiter = new RateLimiter(3, 10 * 60 * 1000)

function clientKey(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for")
  return fwd?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown"
}

export async function POST(req: NextRequest) {
  if (!limiter.allow(clientKey(req), Date.now())) {
    return NextResponse.json(
      { success: false, error: "Too many messages from this address. Please try again later." },
      { status: 429 },
    )
  }

  let parsed: z.infer<typeof bodySchema>
  try {
    parsed = bodySchema.parse(await req.json())
  } catch (error) {
    const message =
      error instanceof z.ZodError
        ? error.issues[0]?.message ?? "Invalid request"
        : "Invalid request body"
    return NextResponse.json({ success: false, error: message }, { status: 400 })
  }

  const { name, email, topic, orderId, message } = parsed

  let db
  try {
    db = getAdminDb()
  } catch (error) {
    console.error("[contact] Server not configured:", error instanceof Error ? error.message : error)
    return NextResponse.json(
      { success: false, error: "The contact form is not configured on the server." },
      { status: 503 },
    )
  }

  try {
    const doc = await db.collection("contact_messages").add({
      name,
      email,
      topic,
      orderId: orderId || null,
      message,
      status: "new",
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    })

    // Optional email notification to the platform inbox (all values escaped).
    const notifyEmail = process.env.CONTACT_NOTIFY_EMAIL?.trim()
    if (notifyEmail) {
      void sendEmail({
        to: notifyEmail,
        subject: `[NazaratJO contact] ${topic} — ${escapeHtml(name)}`,
        html: [
          `<p><strong>${escapeHtml(name)}</strong> &lt;${escapeHtml(email)}&gt;</p>`,
          orderId ? `<p>Order: ${escapeHtml(orderId)}</p>` : "",
          `<pre style="white-space:pre-wrap;font-family:inherit">${escapeHtml(message)}</pre>`,
          `<p style="color:#888">message id: ${doc.id}</p>`,
        ].join(""),
      }).catch((error) => console.error("[contact] Notification email failed:", error))
    }

    return NextResponse.json({ success: true, id: doc.id })
  } catch (error) {
    console.error("[contact] Failed to store the message:", error)
    return NextResponse.json(
      { success: false, error: "Failed to send the message. Please try again in a moment." },
      { status: 500 },
    )
  }
}
