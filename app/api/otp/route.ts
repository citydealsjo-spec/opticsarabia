import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { FieldValue } from "firebase-admin/firestore"
import { getAdminDb } from "@/lib/admin-db"
import { RateLimiter } from "@/lib/checkout-schema"
import {
  OTP_LENGTH,
  OTP_TTL_MS,
  generateOtpCode,
  hashOtpCode,
  isValidPhone,
  isOtpExpired,
  nextOtpRequestWindow,
  normalizePhone,
  otpAttemptsExhausted,
  otpRequestAllowed,
  safeEqualHex,
  signOtpToken,
  type OtpDoc,
} from "@/lib/otp"
import { getSmsSender, otpSmsBody } from "@/lib/sms"

export const runtime = "nodejs"

// Per-IP request limiter: 6 calls / 10 min (covers both send + verify).
const ipLimiter = new RateLimiter(6, 10 * 60 * 1000)
let lastCleanup = Date.now()

function clientKey(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for")
  return fwd?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown"
}

let ephemeralSecret: string | null = null
function otpSecret(): string {
  const configured = process.env.OTP_SECRET?.trim()
  if (configured) return configured
  if (!ephemeralSecret) {
    ephemeralSecret = crypto.randomUUID() + crypto.randomUUID()
    console.warn("[otp] OTP_SECRET is not set — using an ephemeral instance secret (dev mode).")
  }
  return ephemeralSecret
}

const requestSchema = z.object({
  phone: z.string().trim().min(7).max(20),
  lang: z.enum(["ar", "en"]).default("ar"),
})

const verifySchema = z.object({
  phone: z.string().trim().min(7).max(20),
  code: z.string().trim().regex(/^\d{4,8}$/, "code must be 4-8 digits"),
})

/** POST — request a verification code for a phone number. */
export async function POST(req: NextRequest) {
  const now = Date.now()
  if (now - lastCleanup > 60_000) {
    ipLimiter.cleanup(now)
    lastCleanup = now
  }
  if (!ipLimiter.allow(clientKey(req), now)) {
    return NextResponse.json({ success: false, error: "Too many requests. Try again later." }, { status: 429 })
  }

  let parsed: ReturnType<typeof requestSchema.parse>
  try {
    parsed = requestSchema.parse(await req.json())
  } catch (error) {
    const message = error instanceof z.ZodError ? error.issues[0]?.message ?? "Invalid request" : "Invalid request"
    return NextResponse.json({ success: false, error: message }, { status: 400 })
  }

  if (!isValidPhone(parsed.phone)) {
    return NextResponse.json(
      { success: false, error: "Enter a valid phone number (e.g. +9627XXXXXXXX or 07XXXXXXXX)." },
      { status: 400 },
    )
  }
  const phone = normalizePhone(parsed.phone)

  let db: ReturnType<typeof getAdminDb>
  try {
    db = getAdminDb()
  } catch {
    return NextResponse.json(
      { success: false, error: "Verification is not available right now." },
      { status: 503 },
    )
  }

  const docRef = db.doc(`otp_verifications/${phone}`)
  const snap = await docRef.get()
  const existing = (snap.data() ?? null) as OtpDoc | null

  if (existing && !otpRequestAllowed(existing, now)) {
    return NextResponse.json(
      { success: false, error: "Too many code requests for this number. Please wait a few minutes." },
      { status: 429 },
    )
  }

  const code = generateOtpCode()
  const window = existing ? nextOtpRequestWindow(existing, now) : { requestCount: 1, windowStart: now }

  await docRef.set(
    {
      codeHash: hashOtpCode(otpSecret(), phone, code),
      expiresAt: now + OTP_TTL_MS,
      attempts: 0,
      consumed: false,
      tokenUsed: false,
      requestCount: window.requestCount,
      windowStart: window.windowStart,
      lastRequestedAt: now,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  )

  const sms = getSmsSender()
  const result = await sms.send({ to: phone, body: otpSmsBody(code, parsed.lang) })
  if (!result.ok) {
    console.error(`[otp] SMS delivery failed (${result.provider}):`, result.error)
    return NextResponse.json(
      { success: false, error: "Could not send the SMS right now. Please try again." },
      { status: 502 },
    )
  }

  console.info(`[otp] Code sent to ${phone} via ${result.provider} (${OTP_LENGTH} digits, ${OTP_TTL_MS / 60000} min)`)
  return NextResponse.json({
    success: true,
    provider: result.provider,
    expiresAt: now + OTP_TTL_MS,
    devHint: result.provider === "console" ? "SMS_PROVIDER=console — the code is in the server log." : undefined,
  })
}

/** PUT — verify the code and receive a single-use checkout token. */
export async function PUT(req: NextRequest) {
  const now = Date.now()
  if (now - lastCleanup > 60_000) {
    ipLimiter.cleanup(now)
    lastCleanup = now
  }
  if (!ipLimiter.allow(clientKey(req), now)) {
    return NextResponse.json({ success: false, error: "Too many requests. Try again later." }, { status: 429 })
  }

  let parsed: ReturnType<typeof verifySchema.parse>
  try {
    parsed = verifySchema.parse(await req.json())
  } catch (error) {
    const message = error instanceof z.ZodError ? error.issues[0]?.message ?? "Invalid request" : "Invalid request"
    return NextResponse.json({ success: false, error: message }, { status: 400 })
  }

  if (!isValidPhone(parsed.phone)) {
    return NextResponse.json({ success: false, error: "Invalid phone number." }, { status: 400 })
  }
  const phone = normalizePhone(parsed.phone)

  let db: ReturnType<typeof getAdminDb>
  try {
    db = getAdminDb()
  } catch {
    return NextResponse.json({ success: false, error: "Verification is not available right now." }, { status: 503 })
  }

  const docRef = db.doc(`otp_verifications/${phone}`)
  const snap = await docRef.get()
  const doc = (snap.data() ?? null) as OtpDoc | null

  if (!doc) {
    return NextResponse.json({ success: false, error: "Request a code first." }, { status: 400 })
  }
  if (doc.consumed || doc.tokenUsed) {
    return NextResponse.json(
      { success: false, error: "This verification was already used. Request a new code." },
      { status: 400 },
    )
  }
  if (isOtpExpired(doc, now)) {
    return NextResponse.json({ success: false, error: "The code has expired. Request a new one." }, { status: 400 })
  }
  if (otpAttemptsExhausted(doc)) {
    return NextResponse.json(
      { success: false, error: "Too many wrong attempts. Request a new code." },
      { status: 429 },
    )
  }

  if (!safeEqualHex(doc.codeHash, hashOtpCode(otpSecret(), phone, parsed.code))) {
    await docRef.update({ attempts: FieldValue.increment(1) })
    const attemptsLeft = Math.max(0, 5 - (doc.attempts + 1))
    return NextResponse.json(
      { success: false, error: `Incorrect code. ${attemptsLeft} attempts left.` },
      { status: 400 },
    )
  }

  const token = signOtpToken(otpSecret(), phone, now)
  await docRef.update({ consumed: true, tokenUsed: false, updatedAt: FieldValue.serverTimestamp() })

  return NextResponse.json({ success: true, token })
}
