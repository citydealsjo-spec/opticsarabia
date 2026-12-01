import { NextRequest, NextResponse } from "next/server"
import { getAdminAuth, getAdminDb } from "@/lib/admin-db"
import { sendEmail, welcomeEmail } from "@/lib/email"

/**
 * POST /api/auth/welcome — send the one-time welcome email.
 *
 * The client calls this right after it creates a brand-new users/{uid}
 * profile (Google sign-in, buyer registration or vendor registration).
 * The ID token is verified server-side and the `welcomeEmailSent` flag on
 * the profile makes it idempotent, so a repeated or forged client call
 * cannot spam the address.
 *
 * Requires FIREBASE_SERVICE_ACCOUNT (to verify the token). If
 * RESEND_API_KEY is unset the email is skipped — consistent with the
 * rest of the app where emails are optional.
 */
export async function POST(request: NextRequest) {
  let uid = ""
  try {
    const body = (await request.json()) as { idToken?: unknown }
    const idToken = typeof body.idToken === "string" ? body.idToken : ""
    if (!idToken) {
      return NextResponse.json({ success: false, error: "missing idToken" }, { status: 400 })
    }

    const decoded = await getAdminAuth().verifyIdToken(idToken)
    uid = decoded.uid
  } catch (error) {
    console.error("Welcome email auth failed:", error instanceof Error ? error.message : error)
    return NextResponse.json({ success: false, error: "invalid token" }, { status: 401 })
  }

  try {
    const profileRef = getAdminDb().doc(`users/${uid}`)
    const snap = await profileRef.get()
    // Admin SDK: `exists` is a property, not a method (unlike the client SDK).
    if (!snap.exists) {
      return NextResponse.json({ success: false, error: "profile not found" }, { status: 404 })
    }
    const data = snap.data() ?? {}
    if (data.welcomeEmailSent) {
      return NextResponse.json({ success: true, skipped: "already-sent" })
    }

    const email = typeof data.email === "string" && data.email ? data.email : ""
    const name = typeof data.name === "string" && data.name ? data.name : "there"
    if (!email) {
      return NextResponse.json({ success: false, error: "no email on profile" }, { status: 400 })
    }

    const result = await sendEmail({
      to: email,
      subject: "Welcome to NazaratJO — مرحباً بك في نظاراتي",
      html: welcomeEmail({ name }),
    })
    if (!result.ok && result.error === "RESEND_API_KEY not set") {
      // Emails are optional by design — do not mark as sent.
      return NextResponse.json({ success: true, skipped: "no-resend-key" })
    }
    if (!result.ok) {
      console.error("Welcome email send failed:", result.error)
      return NextResponse.json({ success: false, error: result.error }, { status: 502 })
    }

    // Admin SDK bypasses Firestore rules, so this flag write is safe here.
    await profileRef.update({ welcomeEmailSent: true })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Welcome email failed:", error instanceof Error ? error.message : error)
    return NextResponse.json({ success: false, error: "internal error" }, { status: 500 })
  }
}
