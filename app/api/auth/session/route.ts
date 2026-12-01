import { NextRequest, NextResponse } from 'next/server'
import { getAdminAuth } from '@/lib/admin-db'

const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000

/**
 * Mint a server-side session cookie from a verified Firebase ID token.
 *
 * The old version of this route returned 405 for POST, so the `__session`
 * cookie could never be created — and a middleware that required that cookie
 * locked every signed-in user out of /account and the dashboards. That
 * middleware has been removed: page access is guarded client-side
 * (onAuthStateChanged + role checks) and the real data boundary is the
 * Firestore security rules. This endpoint now actually works so the cookie
 * can be used for optional server-side gating later.
 *
 * Requires FIREBASE_SERVICE_ACCOUNT to be set (same as /api/checkout).
 */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { idToken?: unknown }
    const idToken = typeof body.idToken === 'string' ? body.idToken : ''
    if (!idToken) {
      return NextResponse.json({ success: false, error: 'missing idToken' }, { status: 400 })
    }

    const adminAuth = getAdminAuth()
    await adminAuth.verifyIdToken(idToken)
    const sessionCookie = await adminAuth.createSessionCookie(idToken, {
      expiresIn: FIVE_DAYS_MS,
    })

    const response = NextResponse.json({ success: true })
    response.cookies.set('__session', sessionCookie, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: FIVE_DAYS_MS / 1000,
    })
    return response
  } catch (error) {
    console.error('Session cookie mint failed:', error instanceof Error ? error.message : error)
    return NextResponse.json({ success: false, error: 'invalid token' }, { status: 401 })
  }
}

/** Clear the session cookie on sign-out. */
export async function DELETE() {
  const response = NextResponse.json({ success: true })
  response.cookies.delete('__session')
  return response
}

export async function GET() {
  return new NextResponse('Method not allowed', { status: 405 })
}
