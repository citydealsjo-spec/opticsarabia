"use client"

import { useState, useEffect, useCallback } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { toast } from "sonner"
import { useCart } from "@/lib/cart-context"
import { useLanguage } from "@/lib/i18n"
import { auth } from "@/lib/firebase"
import { onAuthStateChanged } from "firebase/auth"
import { getDoc, doc } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { Button } from "@/components/ui/button"
import {
  ShoppingBag,
  Trash2,
  ArrowLeft,
  Package,
  MapPin,
  Minus,
  Plus,
  Banknote,
  CreditCard,
  ShieldCheck,
  BadgeCheck,
  Loader2,
  X,
  Eye,
} from "lucide-react"
import { isValidPhone, normalizePhone } from "@/lib/otp"
import { trackBeginCheckout } from "@/lib/analytics"
import { GOVERNORATE_KEYS, type Governorate } from "@/lib/shipping"
import { parseAddresses, type SavedAddress } from "@/lib/addresses"
import { formatPrescriptionSummary } from "@/lib/prescription"

const inputClass =
  "w-full rounded-lg border border-border bg-background px-4 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"

type PaymentMethod = "cod" | "card"

export default function CartPage() {
  const router = useRouter()
  const { items, removeFromCart, updateQuantity, clearCart, cartTotal } = useCart()
  const { t, lang } = useLanguage()
  const c = t.cart
  const [isSubmitting, setIsSubmitting] = useState(false)

  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    address: "",
    email: "",
  })

  // Payment state
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cod")
  const [cardEnabled, setCardEnabled] = useState(false)

  // Coupon state
  const [couponInput, setCouponInput] = useState("")
  const [couponApplied, setCouponApplied] = useState<{ code: string; discount: number } | null>(null)
  const [couponChecking, setCouponChecking] = useState(false)

  // Delivery governorate + live shipping preview
  const [governorate, setGovernorate] = useState<Governorate>("amman")
  const [shipPreview, setShipPreview] = useState<{ feePerShop: number; shops: number; total: number; freeAbove: number | null } | null>(null)

  // Saved addresses from the signed-in buyer's address book (quick-pick)
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([])

  const discountTotal = couponApplied?.discount ?? 0
  const shipTotal = shipPreview?.total ?? 0
  const payableTotal = Math.max(0, Math.round((cartTotal - discountTotal + shipTotal + Number.EPSILON) * 100) / 100)

  const changeGovernorate = (next: Governorate) => {
    setGovernorate(next)
    try {
      localStorage.setItem("nazarat-governorate", next)
    } catch {
      /* private mode — preference just won't persist */
    }
  }

  const applyCoupon = async () => {
    const code = couponInput.trim()
    if (!code || couponChecking || cartTotal <= 0) return
    setCouponChecking(true)
    try {
      const res = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, subtotal: cartTotal }),
      })
      const data = (await res.json()) as { success?: boolean; code?: string; discount?: number; reason?: string }
      if (res.status === 429) {
        toast.error(t.coupons.usageLimit)
        return
      }
      if (!data.success || !data.code || typeof data.discount !== "number") {
        const reasons: Record<string, string> = {
          invalid: t.coupons.invalid,
          inactive: t.coupons.invalid,
          expired: t.coupons.expired,
          min_subtotal: t.coupons.minSubtotal.replace("{min}", ""),
          usage_limit: t.coupons.usageLimit,
          empty_cart: t.coupons.invalid,
        }
        toast.error(reasons[data.reason ?? "invalid"] ?? t.coupons.invalid)
        return
      }
      setCouponApplied({ code: data.code, discount: data.discount })
      setCouponInput("")
      toast.success(
        t.coupons.applied.replace("{code}", data.code).replace("{amount}", `${data.discount.toFixed(2)} JOD`),
      )
    } catch {
      toast.error(t.coupons.invalid)
    } finally {
      setCouponChecking(false)
    }
  }

  // OTP state
  const [otpSent, setOtpSent] = useState(false)
  const [otpSending, setOtpSending] = useState(false)
  const [otpVerifying, setOtpVerifying] = useState(false)
  const [otpCode, setOtpCode] = useState("")
  const [otpToken, setOtpToken] = useState<string | null>(null)
  const [verifiedPhone, setVerifiedPhone] = useState<string | null>(null)
  const [resendIn, setResendIn] = useState(0)

  useEffect(() => {
    fetch("/api/payments/config")
      .then((res) => res.json())
      .then((data: { cardEnabled?: boolean }) => setCardEnabled(Boolean(data.cardEnabled)))
      .catch(() => setCardEnabled(false))
  }, [])

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        try {
          const docSnap = await getDoc(doc(db, "users", user.uid))
          if (docSnap.exists()) {
            const data = docSnap.data()
            setFormData((prev) => ({
              ...prev,
              name: data.name || prev.name,
              phone: data.phone || prev.phone,
              address: data.address || prev.address,
              email: user.email ?? prev.email,
            }))
            // Saved address book (quick-pick) — invalid entries are dropped.
            setSavedAddresses(parseAddresses(data.addresses))
          }
        } catch (error) {
          console.error("Error fetching user profile:", error)
        }
      }
    })
    return () => unsubscribe()
  }, [])

  // Resend countdown
  useEffect(() => {
    if (resendIn <= 0) return
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000)
    return () => clearTimeout(timer)
  }, [resendIn])

  // Restore the saved delivery governorate (best-effort localStorage).
  useEffect(() => {
    const saved = localStorage.getItem("nazarat-governorate")
    if (saved && (GOVERNORATE_KEYS as readonly string[]).includes(saved)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- rehydrating persisted UI preference, same pattern as the cart
      setGovernorate(saved as Governorate)
    }
  }, [])

  const shopCount = new Set(items.map((i) => i.shopId)).size

  // Live shipping preview for the selected governorate + cart shape.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      if (items.length === 0) {
        setShipPreview(null)
        return
      }
      try {
        const res = await fetch(
          `/api/shipping-zones?governorate=${governorate}&shops=${shopCount}&subtotal=${cartTotal.toFixed(2)}`,
        )
        const data = (await res.json()) as {
          success?: boolean
          feePerShop?: number
          shops?: number
          total?: number
          freeAbove?: number | null
        }
        if (!cancelled && data.success && typeof data.total === "number") {
          setShipPreview({
            feePerShop: data.feePerShop ?? 0,
            shops: data.shops ?? shopCount,
            total: data.total,
            freeAbove: data.freeAbove ?? null,
          })
        }
      } catch {
        /* preview is best-effort */
      }
    })()
    return () => {
      cancelled = true
    }
  }, [governorate, shopCount, items.length, cartTotal])

  const handlePhoneChange = (nextPhone: string) => {
    setFormData({ ...formData, phone: nextPhone })
    // Editing the phone invalidates a previous OTP verification
    if (verifiedPhone && normalizePhone(nextPhone) !== verifiedPhone) {
      setVerifiedPhone(null)
      setOtpToken(null)
      setOtpSent(false)
      setOtpCode("")
    }
  }

  const phoneValid = isValidPhone(formData.phone)
  const phoneVerified = verifiedPhone !== null && phoneValid && normalizePhone(formData.phone) === verifiedPhone

  const sendOtp = useCallback(async () => {
    if (!phoneValid || otpSending || resendIn > 0) return
    setOtpSending(true)
    try {
      const res = await fetch("/api/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: formData.phone, lang }),
      })
      const data = (await res.json()) as { success?: boolean; error?: string; devHint?: string }
      if (!res.ok || !data.success) throw new Error(data.error ?? "Failed to send the code.")
      setOtpSent(true)
      setResendIn(60)
      toast.success(c.codeSent)
      if (data.devHint) toast.info(data.devHint, { duration: 10000 })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to send the code.")
    } finally {
      setOtpSending(false)
    }
  }, [formData.phone, lang, otpSending, resendIn, phoneValid, c.codeSent])

  const verifyOtp = useCallback(async () => {
    if (!otpCode.trim() || otpVerifying) return
    setOtpVerifying(true)
    try {
      const res = await fetch("/api/otp", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: formData.phone, code: otpCode.trim() }),
      })
      const data = (await res.json()) as { success?: boolean; token?: string; error?: string }
      if (!res.ok || !data.success || !data.token) throw new Error(data.error ?? "Verification failed.")
      setOtpToken(data.token)
      setVerifiedPhone(normalizePhone(formData.phone))
      toast.success(c.phoneVerified)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Verification failed.")
    } finally {
      setOtpVerifying(false)
    }
  }, [formData.phone, otpCode, otpVerifying, c.phoneVerified])

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault()
    if (items.length === 0 || isSubmitting) return

    if (paymentMethod === "cod" && !phoneVerified) {
      toast.error(c.verifyFirst)
      return
    }
    if (paymentMethod === "card" && !formData.email.trim()) {
      toast.error(c.emailRequired)
      return
    }

    setIsSubmitting(true)
    try {
      const buyerId = auth.currentUser ? auth.currentUser.uid : "guest"
      const buyerEmail = auth.currentUser ? auth.currentUser.email : formData.email.trim()

      trackBeginCheckout(
        cartTotal,
        items.map((i) => ({ id: i.id, name: i.name, price: i.price, quantity: i.quantity })),
      )

      // Signed-in buyers prove who they are with their ID token; the server
      // never trusts the client-sent buyerId on its own.
      const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : ""
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          items: items.map((i) => ({
            id: i.id,
            name: i.name,
            price: i.price,
            quantity: i.quantity,
            shopId: i.shopId,
            ...(i.prescription ? { prescription: i.prescription } : {}),
          })),
          formData: {
            name: formData.name,
            phone: formData.phone,
            address: formData.address,
          },
          buyerId,
          buyerEmail,
          paymentMethod,
          otpToken: paymentMethod === "cod" ? otpToken : undefined,
          couponCode: couponApplied?.code,
          governorate,
          lang,
        }),
      })

      const data = (await res.json()) as {
        success?: boolean
        error?: string
        cartGroupId?: string
        paymentUrl?: string
      }

      if (!res.ok || !data.success) {
        throw new Error(data.error || "Checkout failed. Please try again.")
      }

      clearCart()

      if (paymentMethod === "card" && data.paymentUrl) {
        window.location.href = data.paymentUrl
        return
      }

      toast.success(c.orderPlaced, { duration: 6000 })
      router.push("/account")
    } catch (error) {
      console.error("Checkout failed", error)
      toast.error(error instanceof Error ? error.message : "Checkout failed. Please try again.")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-muted/30 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto">
        <Link
          href="/search"
          className="inline-flex items-center text-sm font-medium text-muted-foreground hover:text-primary mb-6"
        >
          <ArrowLeft className="size-4 me-2 rtl:rotate-180" />
          {c.back}
        </Link>
        <h1 className="text-3xl font-bold tracking-tight text-foreground mb-8">{c.title}</h1>

        {items.length === 0 ? (
          <div className="bg-background rounded-2xl border border-border p-12 text-center shadow-sm">
            <ShoppingBag className="size-16 mx-auto text-muted-foreground/50 mb-4" />
            <h2 className="text-xl font-semibold mb-2">{c.empty}</h2>
            <p className="text-muted-foreground mb-6">{c.emptyDesc}</p>
            <Link href="/search" className="inline-flex">
              <Button size="lg">{c.startShopping}</Button>
            </Link>
          </div>
        ) : (
          <div className="grid lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-4">
              <div className="bg-background rounded-2xl border border-border shadow-sm overflow-hidden">
                <ul className="divide-y divide-border">
                  {items.map((item) => {
                    const max = item.stock ?? 99
                    return (
                      <li key={item.id} className="p-4 sm:p-6 flex gap-4">
                        <div className="size-20 rounded-lg border border-border bg-muted shrink-0 overflow-hidden relative flex items-center justify-center">
                          {item.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={item.imageUrl}
                              alt={item.name}
                              className="object-cover w-full h-full"
                              referrerPolicy="no-referrer"
                              loading="lazy"
                            />
                          ) : (
                            <ShoppingBag className="size-8 text-muted-foreground/50" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0 flex flex-col justify-between">
                          <div>
                            <div className="flex justify-between items-start">
                              <h3 className="font-semibold text-lg line-clamp-1 pe-4">
                                {item.name}
                                {item.variantLabel ? (
                                  <span className="text-sm font-normal text-muted-foreground">
                                    {" "}— {item.variantLabel}
                                  </span>
                                ) : null}
                              </h3>
                              <p className="font-bold whitespace-nowrap">
                                {(item.price * item.quantity).toFixed(2)} JOD
                              </p>
                            </div>
                            <div className="flex items-center gap-2 mt-1 text-sm text-muted-foreground">
                              <Package className="size-3.5" />
                              {c.soldBy} {item.shopName}
                              <MapPin className="size-3.5 ms-2" />
                              {item.city}
                            </div>
                            {item.prescription ? (
                              <div className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                                <Eye className="size-3.5 shrink-0" />
                                <span className="truncate">
                                  {item.prescription.mode === "contact"
                                    ? t.prescription.attachedLater
                                    : `${t.prescription.attached}: ${formatPrescriptionSummary(item.prescription)}`}
                                </span>
                              </div>
                            ) : null}
                          </div>
                          <div className="flex items-center justify-between mt-4">
                            <div className="inline-flex items-center rounded-lg border border-border">
                              <button
                                type="button"
                                aria-label={c.decrease}
                                className="px-2.5 py-1.5 hover:bg-muted/50 disabled:opacity-30"
                                disabled={item.quantity <= 1}
                                onClick={() => updateQuantity(item.id, item.quantity - 1)}
                              >
                                <Minus className="size-3.5" />
                              </button>
                              <span
                                className="min-w-10 text-center text-sm font-medium"
                                aria-live="polite"
                              >
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                aria-label={c.increase}
                                className="px-2.5 py-1.5 hover:bg-muted/50 disabled:opacity-30"
                                disabled={item.quantity >= max}
                                onClick={() => updateQuantity(item.id, item.quantity + 1)}
                              >
                                <Plus className="size-3.5" />
                              </button>
                            </div>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-destructive hover:text-destructive hover:bg-destructive/10"
                              onClick={() => removeFromCart(item.id)}
                            >
                              <Trash2 className="size-4 me-2" />
                              {c.remove}
                            </Button>
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div>
            </div>

            <div className="lg:col-span-1">
              <div className="bg-background rounded-2xl border border-border shadow-sm p-6 sticky top-24">
                <h2 className="text-xl font-semibold mb-6">{c.summary}</h2>
                <div className="flex justify-between items-center mb-4 text-muted-foreground">
                  <span>{c.subtotal}</span>
                  <span>{cartTotal.toFixed(2)} JOD</span>
                </div>
                <div className="flex justify-between items-center mb-2 text-muted-foreground">
                  <span>{t.shipping.feeLabel}</span>
                  <span>
                    {shipPreview
                      ? shipPreview.total === 0
                        ? t.shipping.freeLabel
                        : shipPreview.shops > 1
                          ? `${shipPreview.shops} × ${shipPreview.feePerShop.toFixed(2)} = ${shipPreview.total.toFixed(2)} JOD`
                          : `${shipPreview.total.toFixed(2)} JOD`
                      : c.shippingAtDelivery}
                  </span>
                </div>
                {shipPreview?.freeAbove ? (
                  <p className="text-xs text-muted-foreground mb-4">
                    {t.shipping.freeAbove.replace("{amount}", shipPreview.freeAbove.toFixed(2))}
                  </p>
                ) : (
                  <div className="h-4 mb-4" />
                )}

                {/* Discount coupon */}
                {couponApplied ? (
                  <div className="flex justify-between items-center mb-4 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
                    <span className="font-medium">
                      {t.coupons.discountLabel} · {couponApplied.code}
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="font-semibold text-primary">
                        -{discountTotal.toFixed(2)} JOD
                      </span>
                      <button
                        type="button"
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => setCouponApplied(null)}
                        aria-label={t.coupons.remove}
                      >
                        <X className="size-4" />
                      </button>
                    </span>
                  </div>
                ) : (
                  <div className="flex gap-2 mb-4">
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      placeholder={t.coupons.placeholder}
                      aria-label={t.coupons.placeholder}
                      maxLength={40}
                      className={`${inputClass} flex-1`}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!couponInput.trim() || couponChecking || cartTotal <= 0}
                      onClick={applyCoupon}
                    >
                      {couponChecking ? <Loader2 className="size-4 animate-spin" /> : null}
                      {t.coupons.apply}
                    </Button>
                  </div>
                )}

                {discountTotal > 0 ? (
                  <div className="flex justify-between items-center mb-4 text-muted-foreground">
                    <span>{t.coupons.discountLabel}</span>
                    <span className="text-primary font-medium">-{discountTotal.toFixed(2)} JOD</span>
                  </div>
                ) : null}
                <div className="border-t border-border pt-4 mb-6">
                  <div className="flex justify-between items-center font-bold text-lg">
                    <span>{c.total}</span>
                    <span>{payableTotal.toFixed(2)} JOD</span>
                  </div>
                </div>

                <form onSubmit={handleCheckout} className="space-y-4">
                  <h3 className="font-semibold pt-2 border-t border-border">{c.deliveryDetails}</h3>

                  {/* Saved addresses quick-pick (signed-in buyers with an address book) */}
                  {savedAddresses.length > 0 ? (
                    <div className="space-y-2">
                      <p className="text-sm font-medium flex items-center gap-1.5">
                        <MapPin className="size-4 text-primary" />
                        {t.quickAddress.title}
                      </p>
                      <div className="grid gap-2">
                        {savedAddresses.map((address) => (
                          <button
                            key={address.id}
                            type="button"
                            onClick={() => {
                              setFormData((prev) => ({
                                ...prev,
                                name: address.name,
                                phone: address.phone,
                                address: address.addressLine,
                              }))
                              changeGovernorate(address.governorate)
                            }}
                            className="rounded-xl border border-border bg-background p-3 text-start transition-colors hover:border-primary hover:bg-primary/5"
                          >
                            <span className="flex items-center justify-between gap-2">
                              <span className="text-sm font-medium">{address.label}</span>
                              <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                                {t.shipping.governorates[address.governorate]}
                              </span>
                            </span>
                            <span className="mt-1 block text-xs text-muted-foreground line-clamp-2">
                              {address.name} · {address.addressLine}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-400 p-3 rounded-lg text-sm border border-amber-200 dark:border-amber-900/50">
                    {t.shipping.perShopNote}
                  </div>
                  <div>
                    <label htmlFor="co-governorate" className="text-sm font-medium block mb-1">
                      {t.shipping.governorateLabel}
                    </label>
                    <select
                      id="co-governorate"
                      required
                      value={governorate}
                      onChange={(e) => changeGovernorate(e.target.value as Governorate)}
                      className={inputClass}
                    >
                      {GOVERNORATE_KEYS.map((gov) => (
                        <option key={gov} value={gov}>
                          {t.shipping.governorates[gov]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="co-name" className="text-sm font-medium block mb-1">
                      {c.fullName}
                    </label>
                    <input
                      id="co-name"
                      required
                      minLength={2}
                      type="text"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="co-phone" className="text-sm font-medium block mb-1">
                      {c.phone}
                    </label>
                    <input
                      id="co-phone"
                      required
                      type="tel"
                      dir="ltr"
                      placeholder="+9627XXXXXXXX"
                      value={formData.phone}
                      onChange={(e) => handlePhoneChange(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="co-address" className="text-sm font-medium block mb-1">
                      {c.address}
                    </label>
                    <textarea
                      id="co-address"
                      required
                      minLength={5}
                      rows={3}
                      value={formData.address}
                      onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="co-email" className="text-sm font-medium block mb-1">
                      {paymentMethod === "card" ? c.emailRequiredLabel : c.emailOptional}
                    </label>
                    <input
                      id="co-email"
                      type="email"
                      dir="ltr"
                      required={paymentMethod === "card"}
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      className={inputClass}
                    />
                  </div>

                  {/* Payment method */}
                  <h3 className="font-semibold pt-2 border-t border-border">{c.paymentMethod}</h3>
                  <div className="space-y-2">
                    <label
                      className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                        paymentMethod === "cod" ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40"
                      }`}
                    >
                      <input
                        type="radio"
                        name="payment"
                        value="cod"
                        checked={paymentMethod === "cod"}
                        onChange={() => setPaymentMethod("cod")}
                        className="mt-1 accent-primary"
                      />
                      <span className="flex-1">
                        <span className="flex items-center gap-2 font-medium text-sm">
                          <Banknote className="size-4" />
                          {c.cod}
                        </span>
                        <span className="block text-xs text-muted-foreground mt-1">{c.codDesc}</span>
                      </span>
                    </label>
                    <label
                      className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                        !cardEnabled
                          ? "border-border opacity-50 cursor-not-allowed"
                          : paymentMethod === "card"
                            ? "border-primary bg-primary/5"
                            : "border-border hover:bg-muted/40"
                      }`}
                    >
                      <input
                        type="radio"
                        name="payment"
                        value="card"
                        disabled={!cardEnabled}
                        checked={paymentMethod === "card"}
                        onChange={() => setPaymentMethod("card")}
                        className="mt-1 accent-primary"
                      />
                      <span className="flex-1">
                        <span className="flex items-center gap-2 font-medium text-sm">
                          <CreditCard className="size-4" />
                          {c.card}
                        </span>
                        <span className="block text-xs text-muted-foreground mt-1">
                          {cardEnabled ? c.cardDesc : c.cardUnavailable}
                        </span>
                      </span>
                    </label>
                  </div>

                  {/* Phone verification (COD) */}
                  {paymentMethod === "cod" && phoneValid && !phoneVerified && (
                    <div className="rounded-xl border border-border bg-muted/30 p-3 space-y-3">
                      <p className="text-sm font-medium flex items-center gap-2">
                        <ShieldCheck className="size-4 text-primary" />
                        {c.verifyPhone}
                      </p>
                      {!otpSent ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="w-full"
                          disabled={otpSending}
                          onClick={sendOtp}
                        >
                          {otpSending ? <Loader2 className="size-4 animate-spin" /> : null}
                          {otpSending ? c.sending : c.sendCode}
                        </Button>
                      ) : (
                        <>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              inputMode="numeric"
                              pattern="\d{6}"
                              maxLength={6}
                              dir="ltr"
                              placeholder="••••••"
                              value={otpCode}
                              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                              className={`${inputClass} text-center tracking-widest`}
                              aria-label={c.enterCode}
                            />
                            <Button
                              type="button"
                              size="sm"
                              disabled={otpCode.length < 6 || otpVerifying}
                              onClick={verifyOtp}
                            >
                              {otpVerifying ? <Loader2 className="size-4 animate-spin" /> : null}
                              {otpVerifying ? c.verifying : c.verify}
                            </Button>
                          </div>
                          <button
                            type="button"
                            className="text-xs text-primary hover:underline disabled:opacity-50"
                            disabled={resendIn > 0 || otpSending}
                            onClick={sendOtp}
                          >
                            {resendIn > 0 ? `${c.resend} (${resendIn}s)` : c.resend}
                          </button>
                        </>
                      )}
                    </div>
                  )}
                  {paymentMethod === "cod" && phoneVerified && (
                    <p className="flex items-center gap-2 text-sm text-green-600 dark:text-green-400">
                      <BadgeCheck className="size-4" />
                      {c.phoneVerified}
                    </p>
                  )}

                  <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
                    {isSubmitting
                      ? c.placingOrder
                      : paymentMethod === "card"
                        ? c.placeOrderCard
                        : c.placeOrderCod}
                  </Button>

                  <p className="text-xs text-muted-foreground text-center leading-5">
                    {c.agreeNote}{" "}
                    <Link href="/legal/terms" className="text-primary hover:underline">
                      {c.termsLink}
                    </Link>{" "}
                    ·{" "}
                    <Link href="/legal/returns" className="text-primary hover:underline">
                      {c.returnsLink}
                    </Link>
                  </p>
                </form>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
