"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { toast } from "sonner"
import { auth, db, googleProvider } from "@/lib/firebase"
import {
  signInWithPopup,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  onAuthStateChanged,
  signOut,
  type User as FirebaseUser,
} from "firebase/auth"
import { collection, query, where, getDocs, doc, getDoc, setDoc, orderBy, serverTimestamp } from "firebase/firestore"
import { User, Package, MapPin, LogOut, Heart, Trash2, FileText, Store } from "lucide-react"
import { Button } from "@/components/ui/button"
import { SiteHeader } from "@/components/site-header"
import { ReturnsPanel, type AccountOrder } from "@/components/account/returns-panel"
import { AddressesPanel } from "@/components/account/addresses-panel"
import { useLanguage } from "@/lib/i18n"
import { useWishlist } from "@/lib/wishlist-context"
import { normalizePrescription, formatPrescriptionSummary } from "@/lib/prescription"
import { notifyWelcomeEmail } from "@/lib/welcome-email"
import { registerBuyer, resolveAccess, mintSessionCookie } from "@/lib/auth-service"

interface OrderLine {
  id: string
  name: string
  price: number
  quantity: number
  prescription?: { mode: string } & Record<string, unknown>
}

interface TrackingEvent {
  status: string
  at?: { seconds: number; nanoseconds: number } | null
}

interface Order {
  id: string
  cartGroupId?: string
  shopId: string
  status: string
  total: number
  subtotal?: number
  discount?: number
  shippingFee?: number
  governorate?: string
  refundedAmount?: number
  paymentMethod?: string
  createdAt: { seconds: number; nanoseconds: number } | null
  updatedAt?: { seconds: number; nanoseconds: number } | null
  items: OrderLine[]
  tracking?: TrackingEvent[]
}

const inputClass =
  "w-full rounded-lg border border-border bg-background px-4 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"

function statusBadgeClass(status: string): string {
  switch (status) {
    case "delivered":
      return "bg-green-100 text-green-800"
    case "confirmed":
      return "bg-blue-100 text-blue-800"
    case "shipped":
      return "bg-indigo-100 text-indigo-800"
    case "out_for_delivery":
      return "bg-cyan-100 text-cyan-800"
    case "pending_payment":
      return "bg-violet-100 text-violet-800"
    case "cancelled":
      return "bg-red-100 text-red-800"
    default:
      return "bg-yellow-100 text-yellow-800"
  }
}

async function fetchProfile(uid: string) {
  const docSnap = await getDoc(doc(db, "users", uid))
  if (docSnap.exists()) {
    const data = docSnap.data()
    return {
      name: data.name || "",
      phone: data.phone || "",
      address: data.address || "",
    }
  }
  return null
}

async function fetchOrders(uid: string): Promise<Order[]> {
  const q = query(
    collection(db, "orders"),
    where("buyerId", "==", uid),
    orderBy("createdAt", "desc"),
  )
  const querySnapshot = await getDocs(q)
  return querySnapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, "id">) }))
}

export default function AccountPage() {
  const router = useRouter()
  const { t, lang } = useLanguage()
  const w = t.wishlist
  const wishlist = useWishlist()
  const [user, setUser] = useState<FirebaseUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [orders, setOrders] = useState<Order[]>([])
  const [saving, setSaving] = useState(false)
  const [profile, setProfile] = useState({
    name: "",
    phone: "",
    address: "",
  })

  // Re-subscribes (and refetches) if the language changes so the toasts stay translated.
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser)
      if (currentUser) {
        try {
          const [loadedProfile, loadedOrders] = await Promise.all([
            fetchProfile(currentUser.uid),
            fetchOrders(currentUser.uid),
          ])
          if (loadedProfile) setProfile(loadedProfile)
          setOrders(loadedOrders)
        } catch (error) {
          console.error("Error loading account data:", error)
          // Tell the operator *which* Firebase piece is misconfigured — a
          // missing composite index and undeployed rules need different
          // fixes, and both currently surface as the same generic toast.
          const code = (error as { code?: string }).code ?? ""
          if (code === "failed-precondition" || code.includes("index")) {
            toast.error(`${t.accountAuth.ordersError} ${t.accountAuth.ordersErrorIndex}`)
          } else if (code === "permission-denied") {
            toast.error(`${t.accountAuth.ordersError} ${t.accountAuth.ordersErrorRules}`)
          } else {
            toast.error(`${t.accountAuth.ordersError} ${t.accountAuth.ordersErrorRules}`)
          }
        }
      }
      setLoading(false)
    })
    return () => unsubscribe()
  }, [t.accountAuth.ordersError, t.accountAuth.ordersErrorIndex, t.accountAuth.ordersErrorRules])

  // Auth form state (sign-in vs buyer registration).
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin")
  const [authBusy, setAuthBusy] = useState<"" | "email" | "google" | "reset">("")
  const [signinEmail, setSigninEmail] = useState("")
  const [signinPassword, setSigninPassword] = useState("")
  const [signupName, setSignupName] = useState("")
  const [signupEmail, setSignupEmail] = useState("")
  const [signupPhone, setSignupPhone] = useState("")
  const [signupPassword, setSignupPassword] = useState("")

  /**
   * Post-sign-in: make sure a profile exists, then route by identity —
   * admin registry > vendor role > customer (stays on /account).
   */
  const afterSignIn = async (user: FirebaseUser) => {
    void mintSessionCookie(user)
    try {
      const access = await resolveAccess(user)
      void notifyWelcomeEmail(user, access.isNewUser)
      if (access.home !== "/account") router.push(access.home)
    } catch (error) {
      console.error("[account] post sign-in routing failed:", error)
      toast.error("Signed in, but your profile could not be loaded. Please refresh.")
    }
  }

  const handleGoogleLogin = async () => {
    if (authBusy) return
    setAuthBusy("google")
    try {
      const result = await signInWithPopup(auth, googleProvider)
      await afterSignIn(result.user)
    } catch (error) {
      console.error("Login failed:", error)
      if ((error as { code?: string }).code === "auth/popup-closed-by-user") return
      toast.error(
        "Google Sign-In failed. Make sure Google Sign-In is enabled in Firebase and this domain is authorized.",
      )
    } finally {
      setAuthBusy("")
    }
  }

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault()
    if (authBusy) return
    setAuthBusy("email")
    try {
      const cred = await signInWithEmailAndPassword(auth, signinEmail.trim(), signinPassword)
      await afterSignIn(cred.user)
    } catch (error) {
      console.error("Email sign-in failed:", error)
      toast.error(t.accountAuth.loginFailed)
    } finally {
      setAuthBusy("")
    }
  }

  const handleBuyerSignUp = async (e: React.FormEvent) => {
    e.preventDefault()
    if (authBusy) return
    if (signupPassword.length < 6) {
      toast.error(t.accountAuth.passwordHint)
      return
    }
    setAuthBusy("email")
    try {
      await registerBuyer({
        email: signupEmail,
        password: signupPassword,
        name: signupName,
        phone: signupPhone || undefined,
      })
      // registerBuyer fires the welcome email + creates the profile.
      await afterSignIn(auth.currentUser as FirebaseUser)
    } catch (error) {
      console.error("Registration failed:", error)
      const code = (error as { code?: string }).code ?? ""
      if (code === "auth/email-already-in-use") {
        toast.error(t.accountAuth.emailInUse)
      } else if (code === "auth/weak-password") {
        toast.error(t.accountAuth.passwordHint)
      } else {
        toast.error(t.accountAuth.registerFailed)
      }
    } finally {
      setAuthBusy("")
    }
  }

  const handleResetPassword = async () => {
    const trimmed = signinEmail.trim()
    if (!trimmed) {
      toast.info(t.accountAuth.resetHint)
      return
    }
    if (authBusy) return
    setAuthBusy("reset")
    try {
      await sendPasswordResetEmail(auth, trimmed)
      toast.success(t.accountAuth.resetSent)
    } catch {
      toast.success(t.accountAuth.resetSent) // never reveal existence
    } finally {
      setAuthBusy("")
    }
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return
    setSaving(true)
    try {
      await setDoc(
        doc(db, "users", user.uid),
        {
          name: profile.name.trim(),
          phone: profile.phone.trim(),
          address: profile.address.trim(),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      )
      toast.success("Profile updated successfully!")
    } catch (error) {
      console.error("Error saving profile:", error)
      toast.error("Failed to save profile.")
    } finally {
      setSaving(false)
    }
  }

  const handleLogout = async () => {
    await signOut(auth)
    // Clear the optional server session cookie too (best-effort).
    try {
      await fetch("/api/auth/session", { method: "DELETE" })
    } catch {
      /* ignore */
    }
    router.push("/")
  }

  if (loading)
    return (
      <div className="min-h-screen flex items-center justify-center" role="status">
        Loading...
      </div>
    )

  if (!user) {
    const a = t.accountAuth
    return (
      <main className="min-h-screen bg-muted/30">
        <SiteHeader />
        <div className="max-w-md mx-auto mt-16 p-8 bg-background rounded-2xl border border-border shadow-sm">
          {/* Customer auth: sign in (Google or email) or create a buyer
              account. Shop owners and wholesalers are pointed to the partner
              registration so each category registers in its own place. */}
          <div className="text-center mb-6">
            <User className="size-12 mx-auto text-muted-foreground mb-4" />
            <h1 className="text-2xl font-bold mb-2">
              {authMode === "signin" ? a.title : a.titleSignup}
            </h1>
            <p className="text-muted-foreground">
              {authMode === "signin" ? a.desc : a.descSignup}
            </p>
          </div>

          {/* Sign-in / register toggle */}
          <div className="grid grid-cols-2 gap-1 mb-6 rounded-xl bg-muted p-1" role="tablist">
            {(["signin", "signup"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={authMode === mode}
                onClick={() => setAuthMode(mode)}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  authMode === mode
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {mode === "signin" ? a.signIn : a.signUp}
              </button>
            ))}
          </div>

          {authMode === "signin" ? (
            <form className="space-y-4" onSubmit={handleEmailSignIn}>
              <div className="space-y-2">
                <label htmlFor="acc-auth-email" className="text-sm font-medium">
                  {a.email}
                </label>
                <input
                  id="acc-auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={signinEmail}
                  onChange={(e) => setSigninEmail(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <label htmlFor="acc-auth-password" className="text-sm font-medium">
                    {a.password}
                  </label>
                  <button
                    type="button"
                    onClick={handleResetPassword}
                    className="text-xs text-primary hover:underline"
                  >
                    {a.forgotPassword}
                  </button>
                </div>
                <input
                  id="acc-auth-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={signinPassword}
                  onChange={(e) => setSigninPassword(e.target.value)}
                  className={inputClass}
                />
              </div>
              <Button type="submit" className="w-full" size="lg" disabled={authBusy !== ""}>
                {authBusy === "email" ? "..." : a.signIn}
              </Button>
            </form>
          ) : (
            <form className="space-y-4" onSubmit={handleBuyerSignUp}>
              <div className="space-y-2">
                <label htmlFor="acc-signup-name" className="text-sm font-medium">
                  {a.name}
                </label>
                <input
                  id="acc-signup-name"
                  type="text"
                  required
                  minLength={2}
                  autoComplete="name"
                  value={signupName}
                  onChange={(e) => setSignupName(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="acc-signup-phone" className="text-sm font-medium">
                  {a.phone}
                </label>
                <input
                  id="acc-signup-phone"
                  type="tel"
                  autoComplete="tel"
                  value={signupPhone}
                  onChange={(e) => setSignupPhone(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="acc-signup-email" className="text-sm font-medium">
                  {a.email}
                </label>
                <input
                  id="acc-signup-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={signupEmail}
                  onChange={(e) => setSignupEmail(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="acc-signup-password" className="text-sm font-medium">
                  {a.password}
                </label>
                <input
                  id="acc-signup-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={signupPassword}
                  onChange={(e) => setSignupPassword(e.target.value)}
                  className={inputClass}
                />
                <p className="text-xs text-muted-foreground">{a.passwordHint}</p>
              </div>
              <Button type="submit" className="w-full" size="lg" disabled={authBusy !== ""}>
                {authBusy === "email" ? "..." : a.signUp}
              </Button>
            </form>
          )}

          <div className="relative my-5">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-background px-2 text-muted-foreground">{a.or}</span>
            </div>
          </div>

          <Button
            variant="outline"
            className="w-full"
            size="lg"
            type="button"
            onClick={handleGoogleLogin}
            disabled={authBusy !== ""}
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
            {authBusy === "google" ? "..." : a.googleSignIn}
          </Button>

          {/* Partner (shop owner / wholesaler) entry points */}
          <div className="mt-6 rounded-xl border border-dashed border-border bg-secondary/30 p-4 text-center">
            <p className="text-sm font-medium text-foreground">{a.partnerHint}</p>
            <div className="mt-2 flex items-center justify-center gap-4 text-sm">
              <Link href="/vendor/register" className="font-semibold text-primary hover:underline">
                {a.partnerLink}
              </Link>
              <span className="text-border" aria-hidden="true">|</span>
              <Link href="/vendor/login" className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-primary hover:underline">
                <Store className="size-4" />
                {a.vendorLink}
              </Link>
            </div>
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-muted/30">
      <SiteHeader />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="flex items-center justify-between mb-8">
          <h1 className="text-3xl font-bold">My Account</h1>
          <Button variant="ghost" onClick={handleLogout}>
            <LogOut className="size-4 mr-2" />
            Log Out
          </Button>
        </div>

        <div className="grid lg:grid-cols-3 gap-8">
          <div className="lg:col-span-1">
            <div className="bg-background rounded-2xl border border-border shadow-sm p-6 sticky top-24">
              <h2 className="text-xl font-semibold flex items-center gap-2 mb-6">
                <MapPin className="size-5 text-primary" />
                Saved Details
              </h2>
              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div>
                  <label htmlFor="acc-name" className="text-sm font-medium mb-1 block">
                    Full Name
                  </label>
                  <input
                    id="acc-name"
                    type="text"
                    required
                    minLength={2}
                    value={profile.name}
                    onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="acc-phone" className="text-sm font-medium mb-1 block">
                    Phone Number
                  </label>
                  <input
                    id="acc-phone"
                    type="tel"
                    required
                    value={profile.phone}
                    onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="acc-address" className="text-sm font-medium mb-1 block">
                    Delivery Address
                  </label>
                  <textarea
                    id="acc-address"
                    required
                    rows={3}
                    value={profile.address}
                    onChange={(e) => setProfile({ ...profile, address: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <Button type="submit" className="w-full" disabled={saving}>
                  {saving ? "Saving..." : "Save Details"}
                </Button>
              </form>
            </div>
          </div>

          <div className="lg:col-span-2">
            <div className="bg-background rounded-2xl border border-border shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-border bg-muted/20">
                <h2 className="text-xl font-semibold flex items-center gap-2">
                  <Package className="size-5" />
                  Order History
                </h2>
              </div>

              {orders.length === 0 ? (
                <div className="p-12 text-center text-muted-foreground">
                  <Package className="size-12 mx-auto text-muted-foreground/30 mb-3" />
                  <p>You haven&apos;t placed any orders yet.</p>
                </div>
              ) : (
                <ul className="divide-y divide-border max-h-[40rem] overflow-y-auto">
                  {orders.map((order) => (
                    <li key={order.id} className="p-6 hover:bg-muted/10 transition-colors">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                        <div>
                          <p className="font-mono text-sm font-medium">Order #{order.id.slice(0, 12)}…</p>
                          <p className="text-sm text-muted-foreground">
                            {order.createdAt
                              ? new Date(order.createdAt.seconds * 1000).toLocaleDateString()
                              : "Just now"}
                          </p>
                        </div>
                        <div className="flex items-center gap-4">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${statusBadgeClass(order.status)}`}
                          >
                            {t.tracking.statuses[order.status as keyof typeof t.tracking.statuses] ??
                              order.status.toUpperCase().replace("_", " ")}
                          </span>
                          <span className="font-bold">
                            {order.total.toFixed(2)} JOD
                            {order.refundedAmount ? (
                              <span className="text-xs font-normal text-muted-foreground block text-end">
                                refunded {order.refundedAmount.toFixed(2)} JOD
                              </span>
                            ) : null}
                          </span>
                          <Link
                            href={`/invoice/${order.id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary hover:text-primary"
                          >
                            <FileText className="size-3.5" aria-hidden />
                            {t.invoice.title}
                          </Link>
                        </div>
                      </div>
                      <div className="bg-muted/30 rounded-lg p-4">
                        <ul className="space-y-2 text-sm">
                          {order.items.map((item, i) => (
                            <li key={i} className="flex justify-between">
                              <span>
                                <span className="font-medium mr-2">{item.quantity}x</span> {item.name}
                                {item.prescription ? (
                                  <span className="ms-2 inline-flex max-w-full items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 align-middle text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                                    {item.prescription.mode === "contact"
                                      ? t.prescription.attachedLater
                                      : normalizePrescription(item.prescription)
                                        ? `${t.prescription.attached}: ${formatPrescriptionSummary(normalizePrescription(item.prescription)!)}`
                                        : t.prescription.attached}
                                  </span>
                                ) : null}
                              </span>
                              <span className="text-muted-foreground">
                                {(item.price * item.quantity).toFixed(2)} JOD
                              </span>
                            </li>
                          ))}
                        </ul>
                        {(order.discount ?? 0) > 0 || (order.shippingFee ?? 0) > 0 ? (
                          <div className="mt-3 pt-3 border-t border-border text-sm space-y-1">
                            {(order.discount ?? 0) > 0 ? (
                              <div className="flex justify-between text-primary">
                                <span>{t.coupons.discountLabel}</span>
                                <span>-{(order.discount ?? 0).toFixed(2)} JOD</span>
                              </div>
                            ) : null}
                            {(order.shippingFee ?? 0) > 0 ? (
                              <div className="flex justify-between text-muted-foreground">
                                <span>{t.shipping.feeLabel}</span>
                                <span>{(order.shippingFee ?? 0).toFixed(2)} JOD</span>
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </div>

                      {/* Order tracking timeline */}
                      <details className="mt-3">
                        <summary className="cursor-pointer text-sm font-medium text-muted-foreground hover:text-foreground select-none">
                          {t.tracking.title}
                        </summary>
                        {order.tracking && order.tracking.length > 0 ? (
                          <ol className="mt-3 space-y-2 border-s-2 border-border ps-4">
                            {order.tracking.map((event, i) => (
                              <li key={i} className="text-sm relative">
                                <span
                                  className="absolute -start-[1.4rem] top-1.5 size-2 rounded-full bg-primary"
                                  aria-hidden
                                />
                                <span className="font-medium">
                                  {t.tracking.statuses[event.status as keyof typeof t.tracking.statuses] ??
                                    event.status}
                                </span>
                                {event.at ? (
                                  <span className="text-muted-foreground ms-2 text-xs">
                                    {new Date(event.at.seconds * 1000).toLocaleString(
                                      lang === "ar" ? "ar-JO" : "en-GB",
                                    )}
                                  </span>
                                ) : null}
                              </li>
                            ))}
                          </ol>
                        ) : (
                          <p className="mt-2 text-sm text-muted-foreground">{t.tracking.empty}</p>
                        )}
                      </details>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>

        <div className="mt-8">
          <AddressesPanel uid={user.uid} />
        </div>

        <div className="mt-8">
          {/* Wishlist */}
          <div className="bg-background rounded-2xl border border-border shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-border bg-muted/20 flex items-center gap-2">
              <Heart className="size-5 text-red-500" />
              <h2 className="text-xl font-semibold">{w.title}</h2>
              {wishlist.items.length > 0 ? (
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                  {wishlist.items.length}
                </span>
              ) : null}
            </div>

            {wishlist.items.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground">
                <Heart className="size-12 mx-auto text-muted-foreground/30 mb-3" />
                <p>{w.empty}</p>
                <p className="text-sm mt-1">{w.emptyHint}</p>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {wishlist.items.map((item) => (
                  <li key={item.productId} className="p-4 flex items-center gap-4 hover:bg-muted/10">
                    <div className="size-16 rounded-lg border border-border bg-muted shrink-0 overflow-hidden">
                      {item.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                          loading="lazy"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Package className="size-6 text-muted-foreground/40" />
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <Link
                        href={`/product/${item.productId}`}
                        className="font-medium line-clamp-1 hover:text-primary"
                      >
                        {lang === "en" && item.nameEn ? item.nameEn : item.name}
                      </Link>
                      <p className="text-sm text-muted-foreground">{item.shopName}</p>
                    </div>
                    <span className="font-semibold whitespace-nowrap">
                      {item.price.toFixed(2)} JOD
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={w.removeFrom}
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => void wishlist.remove(item.productId)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="mt-8">
          <ReturnsPanel orders={orders as AccountOrder[]} />
        </div>
      </div>
    </main>
  )
}
