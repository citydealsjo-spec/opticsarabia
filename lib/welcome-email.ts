"use client"

/**
 * Fire-and-forget: ask the server to send the one-time welcome email.
 *
 * Call this right after a brand-new users/{uid} profile is created
 * (Google sign-in or registration). The server re-verifies the Firebase
 * ID token and its own `welcomeEmailSent` flag, so calling it twice (or
 * for an existing user) is harmless, and a failure never blocks sign-in.
 */
export async function notifyWelcomeEmail(
  user: { getIdToken: () => Promise<string> },
  isNewUser: boolean,
): Promise<void> {
  if (!isNewUser) return
  try {
    const idToken = await user.getIdToken()
    await fetch("/api/auth/welcome", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken }),
    })
  } catch {
    // Welcome email is best-effort — never block the auth flow on it.
  }
}
