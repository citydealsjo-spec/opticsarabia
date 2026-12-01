"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Glasses, Store, Truck, CheckCircle2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/lib/i18n"
import { auth, googleProvider } from "@/lib/firebase"
import {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  type User,
} from "firebase/auth"
import { notifyWelcomeEmail } from "@/lib/welcome-email"
import { becomeVendor, getUserProfile, isAdminUser, mintSessionCookie } from "@/lib/auth-service"
import { homeFor, isVendorRole } from "@/lib/roles"

const inputClass =
  "w-full rounded-lg border border-border bg-background px-4 py-2.5 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"

type BusinessType = "retail" | "wholesale"

export default function VendorRegisterPage() {
  const { t } = useLanguage()
  const v = t.vendorAuth
  const router = useRouter()

  const [step, setStep] = useState(1)
  const [businessType, setBusinessType] = useState<BusinessType>("retail")

  // Step 2 — account credentials
  const [fullName, setFullName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [phone, setPhone] = useState("")

  // Step 3 — business details
  const [businessName, setBusinessName] = useState("")
  const [city, setCity] = useState("")
  const [address, setAddress] = useState("")

  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleNext = () => setStep((s) => s + 1)
  const handleBack = () => setStep((s) => s - 1)

  /**
   * After ANY successful authentication on this page: anyone who already is a
   * vendor or admin goes straight to their dashboard (never re-registered or
   * overwritten); customers and brand-new accounts continue to step 3.
   */
  const continueAfterAuth = async (user: User): Promise<boolean> => {
    const [profile, admin] = await Promise.all([
      getUserProfile(user.uid).catch(() => null),
      isAdminUser(user.uid).catch(() => false),
    ])
    if (admin || isVendorRole(profile?.role)) {
      void mintSessionCookie(user)
      toast.info(v.loginTitle)
      router.push(homeFor({ isAdmin: admin, role: profile?.role }))
      return false
    }
    if (profile?.status === "suspended") {
      toast.error("This account is suspended. Contact support.")
      return false
    }
    return true
  }

  /** Step 2 submit: create the Firebase auth account (email + password). */
  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isSubmitting) return

    if (password.length < 6) {
      toast.error(v.passwordHint)
      return
    }

    setIsSubmitting(true)
    try {
      let user: User
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password)
        user = cred.user
        if (fullName.trim()) await updateProfile(user, { displayName: fullName.trim() })
      } catch (error) {
        // An existing customer who wants to open a shop: if the password they
        // typed is right for that account, upgrade it instead of dead-ending.
        if ((error as { code?: string }).code !== "auth/email-already-in-use") throw error
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password)
        user = cred.user
      }
      if (await continueAfterAuth(user)) setStep(3)
    } catch (error) {
      console.error("Sign up failed:", error)
      const code = (error as { code?: string }).code ?? ""
      if (
        code === "auth/email-already-in-use" ||
        code === "auth/invalid-credential" ||
        code === "auth/wrong-password"
      ) {
        // Email exists but the password does not match that account.
        toast.error(v.emailInUse)
      } else if (code === "auth/weak-password") {
        toast.error(v.passwordHint)
      } else if (code === "auth/invalid-email") {
        toast.error(v.email)
      } else {
        toast.error(v.registerFailed)
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleGoogleSignIn = async () => {
    if (isSubmitting) return
    setIsSubmitting(true)
    try {
      const cred = await signInWithPopup(auth, googleProvider)
      if (await continueAfterAuth(cred.user)) setStep(3)
    } catch (error) {
      console.error("Google sign up failed:", error)
      if ((error as { code?: string }).code === "auth/popup-closed-by-user") return
      toast.error(
        "Google Sign-In failed. Make sure Google Sign-In is enabled in Firebase and this domain is authorized.",
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  /** Step 3 submit: write the shop profile document. */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const user = auth.currentUser
    if (!user || isSubmitting) return

    setIsSubmitting(true)
    try {
      const { isNewProfile } = await becomeVendor(user, {
        name: fullName,
        phone,
        shopName: businessName,
        city,
        address,
        businessType,
      })
      void notifyWelcomeEmail(user, isNewProfile)
      void mintSessionCookie(user)
      setStep(4)
    } catch (error) {
      console.error("Failed to register shop:", error)
      if ((error as { code?: string }).code === "app/already-vendor") {
        router.push("/vendor/dashboard")
        return
      }
      toast.error(v.registerFailed)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-muted/30 py-12 px-4 sm:px-6 lg:px-8 flex flex-col items-center justify-center">
      <div className="w-full max-w-xl">
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center gap-2 mb-6">
            <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Glasses className="size-6" />
            </span>
            <span className="text-2xl font-semibold tracking-tight text-foreground">
              Nazarat<span className="text-primary">JO</span>
            </span>
          </Link>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            {step === 4 ? v.successTitle : v.registerTitle}
          </h1>
          <p className="mt-2 text-muted-foreground">
            {step === 4 ? v.successDesc : v.registerDesc}
          </p>
        </div>

        <div className="bg-background rounded-2xl border border-border shadow-sm overflow-hidden">
          {step < 4 && (
            <div className="bg-secondary/30 px-6 py-4 border-b border-border flex items-center justify-between">
              <div className="flex gap-2">
                {[1, 2, 3].map((s) => (
                  <div
                    key={s}
                    className={`h-2 w-12 rounded-full transition-colors ${
                      step >= s ? "bg-primary" : "bg-primary/20"
                    }`}
                  />
                ))}
              </div>
              <span className="text-sm font-medium text-muted-foreground">
                {step === 1 && v.step1}
                {step === 2 && v.step2}
                {step === 3 && v.step3}
              </span>
            </div>
          )}

          <div className="p-6 sm:p-8">
            {step === 1 && (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => setBusinessType("retail")}
                  aria-pressed={businessType === "retail"}
                  className={`w-full flex items-start gap-4 p-5 rounded-xl border-2 transition-all text-start ${
                    businessType === "retail"
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-primary/50"
                  }`}
                >
                  <span
                    className={`flex size-12 shrink-0 items-center justify-center rounded-lg ${
                      businessType === "retail"
                        ? "bg-primary text-primary-foreground"
                        : "bg-secondary text-foreground"
                    }`}
                  >
                    <Store className="size-6" />
                  </span>
                  <div>
                    <h3 className="text-lg font-semibold">{v.roleShop}</h3>
                    <p className="text-sm text-muted-foreground mt-1">{v.roleShopDesc}</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setBusinessType("wholesale")}
                  aria-pressed={businessType === "wholesale"}
                  className={`w-full flex items-start gap-4 p-5 rounded-xl border-2 transition-all text-start ${
                    businessType === "wholesale"
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-primary/50"
                  }`}
                >
                  <span
                    className={`flex size-12 shrink-0 items-center justify-center rounded-lg ${
                      businessType === "wholesale"
                        ? "bg-primary text-primary-foreground"
                        : "bg-secondary text-foreground"
                    }`}
                  >
                    <Truck className="size-6" />
                  </span>
                  <div>
                    <h3 className="text-lg font-semibold">{v.roleWholesaler}</h3>
                    <p className="text-sm text-muted-foreground mt-1">{v.roleWholesalerDesc}</p>
                  </div>
                </button>

                <div className="mt-8">
                  <Button className="w-full" size="lg" onClick={handleNext}>
                    {v.next}
                  </Button>
                </div>
              </div>
            )}

            {step === 2 && (
              <form className="space-y-5" onSubmit={handleCreateAccount}>
                <div className="space-y-2">
                  <label htmlFor="reg-name" className="text-sm font-medium">
                    {v.name}
                  </label>
                  <input
                    id="reg-name"
                    type="text"
                    required
                    minLength={2}
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="reg-email" className="text-sm font-medium">
                    {v.email}
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="reg-password" className="text-sm font-medium">
                    {v.password}
                  </label>
                  <input
                    id="reg-password"
                    type="password"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={inputClass}
                  />
                  <p className="text-xs text-muted-foreground">{v.passwordHint}</p>
                </div>
                <div className="space-y-2">
                  <label htmlFor="reg-phone" className="text-sm font-medium">
                    {v.phone}
                  </label>
                  <input
                    id="reg-phone"
                    type="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div className="flex gap-3 pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={handleBack}
                    className="w-24"
                    disabled={isSubmitting}
                  >
                    {v.back}
                  </Button>
                  <Button type="submit" className="flex-1" size="lg" disabled={isSubmitting}>
                    {isSubmitting ? "..." : v.next}
                  </Button>
                </div>

                <div className="relative mt-4 mb-2">
                  <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t border-border" />
                  </div>
                  <div className="relative flex justify-center text-xs uppercase">
                    <span className="bg-background px-2 text-muted-foreground">Or</span>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  size="lg"
                  onClick={handleGoogleSignIn}
                  disabled={isSubmitting}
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
                  {v.googleSignIn}
                </Button>
              </form>
            )}

            {step === 3 && (
              <form className="space-y-5" onSubmit={handleSubmit}>
                <div className="space-y-2">
                  <label htmlFor="reg-business" className="text-sm font-medium">
                    {v.businessName}
                  </label>
                  <input
                    id="reg-business"
                    type="text"
                    required
                    minLength={2}
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="reg-city" className="text-sm font-medium">
                    {v.cityLabel ?? "City"}
                  </label>
                  <input
                    id="reg-city"
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="reg-address" className="text-sm font-medium">
                    {v.address}
                  </label>
                  <textarea
                    id="reg-address"
                    rows={3}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div className="flex gap-3 pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={handleBack}
                    className="w-24"
                    disabled={isSubmitting}
                  >
                    {v.back}
                  </Button>
                  <Button type="submit" className="flex-1" size="lg" disabled={isSubmitting}>
                    {isSubmitting ? "..." : v.submit}
                  </Button>
                </div>
              </form>
            )}

            {step === 4 && (
              <div className="text-center py-8">
                <div className="inline-flex size-20 items-center justify-center rounded-full bg-green-100 text-green-600 mb-6">
                  <CheckCircle2 className="size-10" />
                </div>
                <h3 className="text-2xl font-semibold mb-2">{v.successTitle}</h3>
                <p className="text-muted-foreground mb-8">{v.successDesc}</p>

                <div className="flex flex-col sm:flex-row gap-3 justify-center">
                  <Button size="lg" render={<Link href="/vendor/dashboard" />}>
                    {v.goToDashboard}
                  </Button>
                  <Button size="lg" variant="outline" render={<Link href="/" />}>
                    {v.backToHome}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>

        {step < 4 && (
          <p className="mt-8 text-center text-sm text-muted-foreground">
            {v.haveAccount}{" "}
            <Link
              href="/vendor/login"
              className="font-semibold text-primary hover:underline"
            >
              {v.signIn}
            </Link>
          </p>
        )}
      </div>
    </div>
  )
}
