"use client"

import { useState } from "react"
import { Glasses } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/lib/i18n"
import { auth, googleProvider } from "@/lib/firebase"
import {
  signInWithPopup,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
} from "firebase/auth"
import type { User } from "firebase/auth"
import { notifyWelcomeEmail } from "@/lib/welcome-email"
import { mintSessionCookie, resolveAccess } from "@/lib/auth-service"
import { accessAreaFor } from "@/lib/roles"

const inputClass =
  "w-full rounded-lg border border-border bg-background px-4 py-2.5 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"

export default function VendorLoginPage() {
  const { t } = useLanguage()
  const v = t.vendorAuth
  const router = useRouter()

  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState<"" | "email" | "google" | "reset">("")

  const afterSignIn = async (user: User) => {
    try {
      const access = await resolveAccess(user)
      void notifyWelcomeEmail(user, access.isNewUser)
      void mintSessionCookie(user)

      if (access.profile?.status === "suspended" && accessAreaFor({ isAdmin: access.isAdmin, role: access.profile.role }) === "buyer") {
        toast.error("This account is suspended. Contact support.")
      }
      if (accessAreaFor({ isAdmin: access.isAdmin, role: access.profile?.role }) === "buyer") {
        // Customer account on the vendor login: send them to the customer area
        // and tell them how to open a shop instead of silently bouncing.
        toast.info("This is a customer account. To sell on NazaratJO, register as a shop or wholesaler.", {
          action: { label: "Register", onClick: () => router.push("/vendor/register") },
        })
      }
      // admin → /admin/dashboard, shop/wholesaler → /vendor/dashboard, else /account
      router.push(access.home)
    } catch (error) {
      console.error("[vendor-login] post sign-in failed:", error)
      toast.error(v.loginFailed)
      router.push("/")
    }
  }

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy("email")
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password)
      await afterSignIn(cred.user)
    } catch (error) {
      console.error("Email sign in failed:", error)
      const code = (error as { code?: string }).code ?? ""
      if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
        toast.error(v.loginFailed)
      } else if (code === "auth/too-many-requests") {
        toast.error("Too many attempts. Please try again later.")
      } else if (code === "auth/network-request-failed") {
        toast.error("Network error. Check your connection and try again.")
      } else {
        toast.error(v.loginFailed)
      }
    } finally {
      setBusy("")
    }
  }

  const handleGoogleSignIn = async () => {
    if (busy) return
    setBusy("google")
    try {
      const cred = await signInWithPopup(auth, googleProvider)
      await afterSignIn(cred.user)
    } catch (error) {
      console.error("Google sign in failed:", error)
      if ((error as { code?: string }).code === "auth/popup-closed-by-user") return
      toast.error(
        "Google Sign-In failed. Make sure Google Sign-In is enabled in Firebase and this domain is authorized.",
      )
    } finally {
      setBusy("")
    }
  }

  const handleResetPassword = async () => {
    const trimmed = email.trim()
    if (!trimmed) {
      toast.info("Enter your email address above first, then tap forgot password.")
      return
    }
    if (busy) return
    setBusy("reset")
    try {
      await sendPasswordResetEmail(auth, trimmed)
      toast.success(v.resetSent)
    } catch (error) {
      console.error("Password reset failed:", error)
      // Do not reveal whether the email exists
      toast.success(v.resetSent)
    } finally {
      setBusy("")
    }
  }

  return (
    <div className="min-h-screen bg-muted/30 py-12 px-4 sm:px-6 lg:px-8 flex flex-col items-center justify-center">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center gap-2 mb-6">
            <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Glasses className="size-6" />
            </span>
            <span className="text-2xl font-semibold tracking-tight text-foreground">
              Nazarat<span className="text-primary">JO</span>
            </span>
          </Link>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">{v.loginTitle}</h1>
          <p className="mt-2 text-muted-foreground">{v.loginDesc}</p>
        </div>

        <div className="bg-background rounded-2xl border border-border shadow-sm p-6 sm:p-8">
          <form className="space-y-5" onSubmit={handleEmailSignIn}>
            <div className="space-y-2">
              <label htmlFor="vendor-email" className="text-sm font-medium">
                {v.email}
              </label>
              <input
                id="vendor-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <label htmlFor="vendor-password" className="text-sm font-medium">
                  {v.password}
                </label>
                <button
                  type="button"
                  onClick={handleResetPassword}
                  className="text-xs text-primary hover:underline"
                >
                  {v.forgotPassword}
                </button>
              </div>
              <input
                id="vendor-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
              />
            </div>

            <Button type="submit" className="w-full" size="lg" disabled={busy !== ""}>
              {busy === "email" ? "..." : (v.signInBtn ?? v.signIn)}
            </Button>
          </form>

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-background px-2 text-muted-foreground">Or</span>
            </div>
          </div>

          <Button
            variant="outline"
            className="w-full"
            size="lg"
            type="button"
            onClick={handleGoogleSignIn}
            disabled={busy !== ""}
          >
            <svg className="mr-2 h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                fill="#4285F4"
              />
              <path
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                fill="#34A853"
              />
              <path
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                fill="#FBBC05"
              />
              <path
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                fill="#EA4335"
              />
            </svg>
            {busy === "google" ? "..." : v.googleSignIn}
          </Button>
        </div>

        <p className="mt-8 text-center text-sm text-muted-foreground">
          {v.noAccount}{" "}
          <Link
            href="/vendor/register"
            className="font-semibold text-primary hover:underline"
          >
            {v.signUp}
          </Link>
        </p>
      </div>
    </div>
  )
}
