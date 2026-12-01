"use client"

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { toast } from "sonner"
import Image from "next/image"
import { useRouter } from "next/navigation"
import {
  ArrowRight,
  Banknote,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Eye,
  MapPin,
  Minus,
  Plus,
  QrCode,
  Share2,
  ShoppingBag,
  Store,
  Star,
  Truck,
} from "lucide-react"
import Link from "next/link"
import { QRCodeCanvas } from "qrcode.react"
import { Button } from "@/components/ui/button"
import { useCart } from "@/lib/cart-context"
import { useLanguage } from "@/lib/i18n"
import { trackViewItem } from "@/lib/analytics"
import { WhatsAppIcon } from "@/components/whatsapp-button"
import { WishlistHeartButton } from "@/components/wishlist/heart-button"
import { ReviewsSection } from "@/components/product/reviews-section"
import { supportWhatsappPhone, waLink } from "@/lib/whatsapp"
import { makeLineId, type ProductVariant } from "@/lib/variants"
import {
  PrescriptionForm,
  draftToPrescription,
  emptyPrescriptionDraft,
  type PrescriptionDraft,
} from "@/components/product/prescription-form"
import type { PrescriptionInput } from "@/lib/prescription"
import { stockState, normalizeLowStockThreshold } from "@/lib/stock"
import { recordRecentProduct } from "@/lib/recently-viewed"
import { placeholderGradient, visualsFor } from "@/lib/product-visuals"

export interface ProductDTO {
  id: string
  isStatic: boolean
  name: string
  nameEn?: string
  price: number
  category: string
  /** null = platform-managed stock (no cap shown) */
  stock: number | null
  imageUrl?: string
  shopId?: string
  shopName: string
  city: string
  rating: number
  specs?: string
  /** Vendor products may offer variants — the picker becomes mandatory. */
  variants?: ProductVariant[]
  /** The product can be fitted with prescription lenses (eye-power form shows). */
  prescription?: boolean
  /** Vendor-set low-stock threshold for the "only N left" nudge. */
  lowStockThreshold?: number
  /** Static catalog gradient used for the placeholder when no photo exists. */
  accent?: { from: string; to: string }
}

/** Lens preparation choice for prescription-eligible products. */
type RxChoice = "rx" | "none"

/** Sticky header + breadcrumb clearance when smooth-scrolling to a section. */
const SCROLL_OFFSET = 96

/** No-op subscribe: `window.location.origin` never changes after load. */
const noopSubscribe = () => () => {}

export function ProductDetail({ product, siteUrl }: { product: ProductDTO; siteUrl: string }) {
  const router = useRouter()
  const { t, lang } = useLanguage()
  const { addToCart, cartItemCount, cartTotal } = useCart()
  const m = t.marketplace

  const displayName = lang === "en" && product.nameEn ? product.nameEn : product.name
  const categoryLabel =
    m.categories[product.category as keyof typeof m.categories] ?? product.category
  const visuals = visualsFor(product.category)

  /**
   * Share / QR / WhatsApp links must point at the site the shopper is
   * actually on. `siteUrl` is only the SSR fallback (canonical domain) — on a
   * localhost preview the old code encoded the production domain into the QR
   * code, so scanning it never reached the product being viewed.
   */
  const origin = useSyncExternalStore(
    noopSubscribe,
    () => window.location.origin,
    () => siteUrl,
  )
  const shareUrl = `${origin}/product/${product.id}`

  // ---- Variant selection (vendor products with variants only) ----
  const variants = product.variants ?? []
  const firstAvailable = variants.find((v) => v.stock > 0)
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(
    variants.length > 0 ? (firstAvailable?.id ?? null) : null,
  )
  const selectedVariant = variants.find((v) => v.id === selectedVariantId) ?? null

  // ---- Prescription / eye-power capture ----
  const rxEligible = product.prescription === true
  const [rxChoice, setRxChoice] = useState<RxChoice>("rx")
  const [rxDraft, setRxDraft] = useState<PrescriptionDraft>(emptyPrescriptionDraft)
  const [rxInvalid, setRxInvalid] = useState(false)
  /** The eye-power panel is an accordion so the page stays scannable. */
  const [rxOpen, setRxOpen] = useState(false)
  const rxActive = rxEligible && rxChoice === "rx"
  const rx: PrescriptionInput | null = rxActive ? draftToPrescription(rxDraft) : null
  const rxMissing = rxActive && rx === null
  const rxSectionRef = useRef<HTMLDivElement>(null)
  const variantSectionRef = useRef<HTMLDivElement>(null)

  const scrollToSection = (el: HTMLElement | null) => {
    if (!el) return
    const top = el.getBoundingClientRect().top + window.scrollY - SCROLL_OFFSET
    window.scrollTo({ top: Math.max(0, top), behavior: "smooth" })
  }

  const openRxSection = () => {
    setRxOpen(true)
    // Wait a frame so the expanded height is in the layout before measuring.
    window.setTimeout(() => scrollToSection(rxSectionRef.current), 80)
  }

  // ---- Quantity ----
  const displayPrice = selectedVariant
    ? Math.max(0, Math.round((product.price + selectedVariant.priceDelta) * 100) / 100)
    : product.price
  const displayStock = selectedVariant ? selectedVariant.stock : product.stock
  const outOfStock = displayStock !== null && displayStock <= 0
  const needsSelection = variants.length > 0 && !selectedVariant
  const state = stockState(displayStock, normalizeLowStockThreshold(product.lowStockThreshold))
  const lowStockNudge =
    state === "low" ? (m.lowStockLabel ?? "Only {n} left — order soon").replace("{n}", String(displayStock)) : null

  const maxQty = displayStock === null ? 99 : Math.max(1, displayStock)
  const [qty, setQty] = useState(1)
  // Reset the quantity when the selected variant changes by adjusting state
  // during render (no effect needed — the variant id is part of this render).
  const [qtyVariantId, setQtyVariantId] = useState(selectedVariantId)
  if (selectedVariantId !== qtyVariantId) {
    setQtyVariantId(selectedVariantId)
    setQty(1)
  }
  const safeQty = Math.max(1, Math.min(qty, maxQty))

  const [justAdded, setJustAdded] = useState(false)
  const [copied, setCopied] = useState(false)
  /**
   * Only stock blocks the buttons: a missing variant or incomplete
   * prescription explains itself by scrolling to (and revealing) the section
   * that needs attention instead of showing a dead, disabled button.
   */
  const canBuy = !outOfStock

  // Fire the view_item analytics event + record the local "recently viewed"
  // entry exactly once per mounted product.
  const viewedRef = useRef(false)
  useEffect(() => {
    if (viewedRef.current) return
    viewedRef.current = true
    trackViewItem({ id: product.id, name: displayName, price: product.price, category: product.category })
    recordRecentProduct({
      id: product.id,
      name: product.name,
      ...(product.nameEn ? { nameEn: product.nameEn } : {}),
      price: product.price,
      ...(product.imageUrl ? { imageUrl: product.imageUrl } : {}),
      at: Date.now(),
    })
  })

  const waProductLink = waLink(
    supportWhatsappPhone(),
    `${t.whatsapp.greeting} — ${displayName}: ${shareUrl}`,
  )

  const handleShare = async () => {
    const shareData = {
      title: displayName,
      text: `Check out ${displayName} on NazaratJO!`,
      url: shareUrl,
    }

    if (navigator.share) {
      try {
        await navigator.share(shareData)
        return
      } catch (err) {
        if ((err as Error).name === "AbortError") return
        console.error("Error sharing:", err)
      }
    }
    handleCopyLink()
  }

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
      toast.success(t.product.linkCopied)
    } catch (err) {
      console.error("Failed to copy link:", err)
      toast.error(t.product.shareFailed)
    }
  }

  /** Returns true when the line actually landed in the cart. */
  const handleAddToCart = (): boolean => {
    if (needsSelection) {
      toast.error(lang === "ar" ? "يرجى اختيار أحد الخيارات." : "Please pick an option.")
      scrollToSection(variantSectionRef.current)
      return false
    }

    if (rxMissing) {
      setRxInvalid(true)
      toast.error(t.prescription.invalid)
      openRxSection()
      return false
    }

    const result = addToCart(
      {
        id: selectedVariant ? makeLineId(product.id, selectedVariant.id) : product.id,
        name: displayName,
        price: displayPrice,
        imageUrl: product.imageUrl,
        stock: displayStock ?? undefined,
        variantLabel: selectedVariant
          ? lang === "ar"
            ? selectedVariant.labelAr
            : selectedVariant.labelEn
          : undefined,
        ...(rx ? { prescription: rx } : {}),
      },
      product.isStatic ? "nazarat-direct" : (product.shopId ?? product.shopName),
      product.shopName,
      product.city,
      safeQty,
    )

    if (result.ok) {
      toast.success(`${displayName} ${m.addedToCart ?? "added to cart"}`, {
        action: {
          label: t.product.viewCart,
          onClick: () => router.push("/cart"),
        },
      })
      setRxInvalid(false)
      setJustAdded(true)
      return true
    }

    if (result.reason === "out_of_stock") {
      toast.error(m.outOfStock ?? "This item is out of stock.")
    } else {
      toast.error(
        (m.stockLimitReached ?? "You cannot add more than {n} of this item.").replace(
          "{n}",
          String(result.stock),
        ),
      )
    }
    return false
  }

  const handleBuyNow = () => {
    if (handleAddToCart()) router.push("/cart")
  }

  const stockText =
    displayStock === null
      ? (m.inStockLabel ?? "In stock")
      : outOfStock
        ? (m.outOfStockLabel ?? "Out of stock")
        : (m.stockCountLabel ?? "{n} in stock").replace("{n}", String(displayStock))

  const wishlistItem = {
    productId: product.id,
    name: product.name,
    nameEn: product.nameEn,
    price: product.price,
    imageUrl: product.imageUrl,
    shopId: product.isStatic ? "nazarat-direct" : (product.shopId ?? "unknown"),
    shopName: product.shopName,
  }

  const rxChoiceCard = (choice: RxChoice, title: string, desc: string) => {
    const active = rxChoice === choice
    return (
      <button
        type="button"
        aria-pressed={active}
        onClick={() => {
          setRxChoice(choice)
          setRxInvalid(false)
        }}
        className={`rounded-xl border p-3 text-start transition-all ${
          active
            ? "border-primary bg-primary/5 shadow-sm"
            : "border-border bg-background hover:border-primary/40"
        }`}
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <span
            className={`flex size-4 items-center justify-center rounded-full border ${
              active ? "border-primary bg-primary text-primary-foreground" : "border-border"
            }`}
          >
            {active ? <Check className="size-3" /> : null}
          </span>
          {title}
        </span>
        <span className="mt-1 block text-xs text-muted-foreground">{desc}</span>
      </button>
    )
  }

  return (
    <div className="min-h-screen bg-muted/30 pb-32">
      {/* Breadcrumb */}
      <div className="border-b border-border bg-background/80 backdrop-blur">
        <nav
          aria-label="Breadcrumb"
          className="mx-auto flex max-w-6xl items-center gap-1.5 px-4 py-2.5 text-xs text-muted-foreground sm:px-6 lg:px-8"
        >
          <Link href="/" className="shrink-0 transition-colors hover:text-foreground">
            {t.product.home}
          </Link>
          <ChevronRight className="size-3.5 shrink-0 rtl:rotate-180" aria-hidden />
          <Link
            href="/#marketplace"
            className="shrink-0 transition-colors hover:text-foreground"
          >
            {categoryLabel}
          </Link>
          <ChevronRight className="size-3.5 shrink-0 rtl:rotate-180" aria-hidden />
          <span className="truncate text-foreground">{displayName}</span>
        </nav>
      </div>

      <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 lg:px-8 lg:py-8">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,500px)] lg:gap-8 xl:gap-12">
          {/* ---------- Gallery (sticky on desktop) ---------- */}
          <div className="lg:sticky lg:top-24 lg:self-start">
            <div className="relative aspect-square overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
              {product.imageUrl ? (
                <Image
                  src={product.imageUrl}
                  alt={displayName}
                  fill
                  sizes="(max-width: 1024px) 100vw, 55vw"
                  className="object-cover"
                  referrerPolicy="no-referrer"
                  priority
                />
              ) : (
                <div
                  className="absolute inset-0 flex items-center justify-center overflow-hidden"
                  style={{
                    backgroundImage: product.accent
                      ? `linear-gradient(135deg, ${product.accent.from}, ${product.accent.to})`
                      : placeholderGradient(product.category),
                  }}
                  aria-hidden
                >
                  {visuals.deco ? (
                    <visuals.deco
                      className="absolute -end-8 -bottom-8 size-56 text-foreground/10"
                      strokeWidth={1}
                    />
                  ) : null}
                  <visuals.icon
                    className="relative size-32 text-foreground/75 drop-shadow-sm"
                    strokeWidth={1.25}
                  />
                </div>
              )}

              <div className="absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-3 p-4">
                <span className="inline-flex items-center rounded-full bg-background/92 px-2.5 py-1 text-[11px] font-semibold text-foreground shadow-sm backdrop-blur">
                  {categoryLabel}
                </span>
                <WishlistHeartButton
                  item={wishlistItem}
                  className="size-9 rounded-full border-border/60 bg-background/90 shadow-sm backdrop-blur"
                />
              </div>

              <div className="absolute inset-x-0 bottom-0 z-10 flex items-end justify-between gap-3 bg-gradient-to-t from-black/45 to-transparent p-4 pt-12">
                <span className="inline-flex items-center gap-1 rounded-full bg-background/92 px-2.5 py-1 text-xs font-semibold text-foreground shadow-sm backdrop-blur">
                  <Star className="size-3 fill-amber-400 text-amber-400" />
                  {product.rating.toFixed(1)}
                </span>
                {rxEligible ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm">
                    <Eye className="size-3" />
                    {t.prescription.badge}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {/* ---------- Buy column ---------- */}
          <div className="min-w-0 space-y-4">
            {/* Title */}
            <div className="space-y-1.5">
              <h1 className="text-2xl font-bold leading-tight tracking-tight text-foreground sm:text-3xl">
                {displayName}
              </h1>
              {product.specs ? (
                <p className="text-sm leading-relaxed text-muted-foreground">{product.specs}</p>
              ) : null}
            </div>

            {/* One unified purchase card — every step separated by a divider */}
            <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
              {/* Price + availability */}
              <div className="flex items-start justify-between gap-3 px-4 py-4 sm:px-5">
                <div className="min-w-0">
                  <p className="text-3xl font-bold tabular-nums tracking-tight text-foreground">
                    {displayPrice.toFixed(2)}{" "}
                    <span className="text-sm font-medium text-muted-foreground">JOD</span>
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span
                      className={`size-1.5 shrink-0 rounded-full ${
                        outOfStock ? "bg-red-500" : "bg-emerald-500"
                      }`}
                      aria-hidden
                    />
                    {stockText}
                  </p>
                </div>
                {lowStockNudge ? (
                  <span
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20"
                    role="status"
                  >
                    {lowStockNudge}
                  </span>
                ) : null}
              </div>

              {/* Shop */}
              <div className="flex items-center gap-3 border-t border-border px-4 py-3 sm:px-5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Store className="size-5" />
                </span>
                <div className="min-w-0 flex-1 leading-tight">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {product.shopName}
                  </p>
                  <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                    <MapPin className="size-3 shrink-0" />
                    {product.city}
                  </p>
                </div>
                {!product.isStatic && product.shopId ? (
                  <Link
                    href={`/shop/${product.shopId}`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-foreground transition hover:border-primary/40 hover:text-primary"
                  >
                    <Store className="size-3.5" />
                    {t.shop.visitStore}
                  </Link>
                ) : null}
              </div>

              {/* Variant picker */}
              {variants.length > 0 ? (
                <div ref={variantSectionRef} className="border-t border-border px-4 py-4 sm:px-5">
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {lang === "ar" ? "الخيارات" : "Options"}
                    </span>
                    {needsSelection ? (
                      <span className="text-xs text-destructive">
                        {lang === "ar" ? "يرجى اختيار أحد الخيارات." : "Please pick an option."}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {variants.map((variant) => {
                      const selected = variant.id === selectedVariantId
                      const soldOut = variant.stock <= 0
                      const label = lang === "ar" ? variant.labelAr : variant.labelEn
                      return (
                        <button
                          key={variant.id}
                          type="button"
                          disabled={soldOut}
                          onClick={() => setSelectedVariantId(variant.id)}
                          aria-pressed={selected}
                          className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors disabled:opacity-40 disabled:line-through ${
                            selected
                              ? "border-primary bg-primary/5 text-primary font-medium"
                              : "border-border hover:border-primary/50"
                          }`}
                        >
                          {variant.colorHex ? (
                            <span
                              className="size-3.5 rounded-full border border-border"
                              style={{ backgroundColor: variant.colorHex }}
                              aria-hidden
                            />
                          ) : null}
                          {label}
                          {variant.priceDelta !== 0 ? (
                            <span className="text-xs text-muted-foreground" dir="ltr">
                              {variant.priceDelta > 0 ? "+" : ""}
                              {variant.priceDelta.toFixed(2)}
                            </span>
                          ) : null}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ) : null}

              {/* Eye power — collapsed until needed */}
              {rxEligible ? (
                <div ref={rxSectionRef} className="border-t border-border">
                  <button
                    type="button"
                    aria-expanded={rxOpen}
                    onClick={() => setRxOpen((v) => !v)}
                    className="flex w-full items-center gap-3 px-4 py-3.5 text-start transition-colors hover:bg-muted/40 sm:px-5"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Eye className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-foreground">
                        {t.prescription.eyePower}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                        {rxChoice === "rx" ? t.prescription.needRx : t.prescription.standardLenses}
                      </span>
                    </span>
                    {rxMissing ? (
                      <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-600/20">
                        {lang === "ar" ? "مطلوب" : "Required"}
                      </span>
                    ) : null}
                    <ChevronDown
                      className={`size-4 shrink-0 text-muted-foreground transition-transform duration-200 ${
                        rxOpen ? "rotate-180" : ""
                      }`}
                      aria-hidden
                    />
                  </button>

                  {rxOpen ? (
                    <div className="px-4 pb-4 sm:px-5">
                      <div className="grid gap-2 sm:grid-cols-2">
                        {rxChoiceCard("rx", t.prescription.needRx, t.prescription.needRxDesc)}
                        {rxChoiceCard(
                          "none",
                          t.prescription.standardLenses,
                          t.prescription.standardLensesDesc,
                        )}
                      </div>

                      {rxActive ? (
                        <div className="mt-3">
                          <PrescriptionForm
                            draft={rxDraft}
                            onChange={(next) => {
                              setRxDraft(next)
                              setRxInvalid(false)
                            }}
                            invalid={rxInvalid && rxMissing}
                          />
                        </div>
                      ) : (
                        <p className="mt-3 rounded-xl bg-muted/50 px-3 py-2.5 text-xs text-muted-foreground">
                          {t.prescription.rxHidden}
                        </p>
                      )}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Quantity + actions */}
              <div className="border-t border-border px-4 py-4 sm:px-5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-foreground">{t.product.qty}</span>
                  <div className="flex items-center gap-1 rounded-xl border border-border bg-background p-1">
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={lang === "ar" ? "إنقاص الكمية" : "Decrease quantity"}
                      disabled={safeQty <= 1}
                      onClick={() => setQty((q) => Math.max(1, q - 1))}
                    >
                      <Minus className="size-4" />
                    </Button>
                    <span
                      className="w-8 text-center text-sm font-semibold tabular-nums text-foreground"
                      aria-live="polite"
                    >
                      {safeQty}
                    </span>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={lang === "ar" ? "زيادة الكمية" : "Increase quantity"}
                      disabled={safeQty >= maxQty}
                      onClick={() => setQty((q) => Math.min(maxQty, q + 1))}
                    >
                      <Plus className="size-4" />
                    </Button>
                  </div>
                </div>

                {rxMissing ? (
                  <button
                    type="button"
                    onClick={openRxSection}
                    className="mt-3 flex w-full items-center gap-2 rounded-xl bg-primary/5 px-3 py-2.5 text-start text-xs font-medium text-primary transition hover:bg-primary/10"
                  >
                    <Eye className="size-4 shrink-0" />
                    {lang === "ar"
                      ? "أدخل قوة العين للمتابعة"
                      : "Enter your eye power to continue"}
                    <ChevronRight className="ms-auto size-4 shrink-0 rtl:rotate-180" aria-hidden />
                  </button>
                ) : null}

                <div className="mt-3 flex flex-col gap-2">
                  <Button
                    className="h-11 w-full rounded-xl px-6 font-semibold"
                    disabled={!canBuy}
                    onClick={handleAddToCart}
                  >
                    <ShoppingBag className="size-4" />
                    {m.addToCart}
                  </Button>
                  <Button
                    variant="secondary"
                    className="h-11 w-full rounded-xl px-6 font-semibold"
                    disabled={!canBuy}
                    onClick={handleBuyNow}
                  >
                    {t.product.buyNow}
                    <ArrowRight className="size-4 rtl:rotate-180" />
                  </Button>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" className="rounded-lg" onClick={handleShare}>
                    <Share2 className="size-4" />
                    {t.product.share}
                  </Button>
                  {waProductLink ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-lg"
                      render={
                        <a
                          href={waProductLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={t.whatsapp.askAboutProduct}
                        />
                      }
                    >
                      <WhatsAppIcon className="size-4" />
                      {t.whatsapp.askAboutProduct}
                    </Button>
                  ) : null}
                  <WishlistHeartButton item={wishlistItem} className="rounded-lg" />
                </div>
              </div>
            </div>

            {/* Added → straight to checkout */}
            {justAdded ? (
              <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
                  <Check className="size-4" />
                </span>
                <p className="min-w-0 flex-1 text-sm font-medium text-emerald-900">
                  {t.product.addedBanner}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    className="rounded-lg"
                    onClick={() => router.push("/cart")}
                  >
                    {t.product.checkout}
                    <ArrowRight className="size-4 rtl:rotate-180" />
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setJustAdded(false)}>
                    {t.product.keepShopping}
                  </Button>
                </div>
              </div>
            ) : null}

            {/* Trust — one slim row instead of two stacked cards */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-border bg-card px-4 py-3">
              <span className="flex items-center gap-2 text-xs font-medium text-foreground">
                <Banknote className="size-4 shrink-0 text-primary" />
                {t.product.trustCod}
              </span>
              <span className="flex items-center gap-2 text-xs font-medium text-foreground">
                <Truck className="size-4 shrink-0 text-primary" />
                {t.product.trustDelivery}
              </span>
            </div>

            {/* Share / QR — compact utility row */}
            <div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-3.5 py-3">
              <a
                href={shareUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t.product.openLink}
                className="shrink-0 rounded-xl bg-white p-1.5 ring-1 ring-border transition hover:ring-primary"
              >
                <QRCodeCanvas value={shareUrl} size={68} level="M" />
              </a>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <QrCode className="size-3.5 text-primary" />
                  {t.product.scanToShare}
                </p>
                <p className="mt-1 truncate text-[11px] text-muted-foreground" dir="ltr">
                  {shareUrl}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Button size="xs" variant="outline" onClick={handleCopyLink}>
                    <Copy className="size-3" />
                    {copied ? "✓" : t.product.copyLink}
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    render={
                      <a href={shareUrl} target="_blank" rel="noopener noreferrer" />
                    }
                  >
                    <ExternalLink className="size-3" />
                    {t.product.openLink}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <ReviewsSection productId={product.id} fallbackRating={product.rating} />
      </main>

      {/* Floating cart / checkout bar */}
      {cartItemCount > 0 ? (
        <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] start-4 end-4 z-40 md:bottom-4 md:start-auto md:end-6 md:w-auto">
          <div className="mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-border bg-background/95 p-2 ps-3 shadow-xl backdrop-blur sm:mx-0">
            <span className="relative flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <ShoppingBag className="size-5" />
              <span className="absolute -top-1.5 -end-1.5 flex size-5 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                {cartItemCount}
              </span>
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="text-[11px] text-muted-foreground">{t.product.viewCart}</p>
              <p className="text-sm font-bold tabular-nums text-foreground">
                {cartTotal.toFixed(2)} JOD
              </p>
            </div>
            <Button className="h-9 shrink-0 rounded-xl" onClick={() => router.push("/cart")}>
              {t.product.checkout}
              <ArrowRight className="size-4 rtl:rotate-180" />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
