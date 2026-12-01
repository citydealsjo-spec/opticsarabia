"use client"

import { useMemo, useState, useEffect } from "react"
import Image from "next/image"
import Link from "next/link"
import { toast } from "sonner"
import {
  Star,
  MapPin,
  ShieldCheck,
  ShoppingBag,
  Loader2,
  Store,
  Eye,
  Share2,
  Sparkles,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage, type Dict } from "@/lib/i18n"
import { customerProducts, type Category } from "@/lib/catalog-data"
import { useCart } from "@/lib/cart-context"
import { db } from "@/lib/firebase"
import { collection, query, getDocs, orderBy, limit } from "firebase/firestore"
import { WishlistHeartButton } from "@/components/wishlist/heart-button"

type Filter = "all" | Category

interface ShopProductData {
  name: string
  price: number
  category: string
  stock: number
  imageUrl?: string
  shopId: string
  shopName?: string
  city?: string
}

interface CardProduct {
  id: string
  category: string
  isStatic: boolean
  raw: (ShopProductData & { id: string }) | (typeof customerProducts)[number]
  imageUrl?: string
  accent: { from: string; to: string }
  icon?: (typeof customerProducts)[number]["icon"]
  deco?: (typeof customerProducts)[number]["deco"]
  price: number
  rating: number
  contactTone?: string
  badge?: string
  key: string
}

export function MarketplaceSection() {
  const { t, lang } = useLanguage()
  const m = t.marketplace
  const { addToCart } = useCart()
  const [filter, setFilter] = useState<Filter>("all")
  const [fbProducts, setFbProducts] = useState<(ShopProductData & { id: string })[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    async function loadProducts() {
      try {
        const q = query(collection(db, "products"), orderBy("createdAt", "desc"), limit(20))
        const snap = await getDocs(q)
        if (!cancelled) {
          setFbProducts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as ShopProductData) })))
        }
      } catch (e) {
        console.error("Failed to fetch marketplace products", e)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    loadProducts()
    return () => {
      cancelled = true
    }
  }, [])

  const combinedProducts = useMemo<CardProduct[]>(() => {
    const mapped: CardProduct[] = fbProducts.map((fp) => ({
      id: fp.id,
      category: fp.category || "eyewear",
      isStatic: false,
      raw: fp,
      imageUrl: fp.imageUrl,
      accent: { from: "#E2E8F0", to: "#F8FAFC" },
      price: fp.price,
      rating: 5,
      key: "",
    }))

    const staticMapped: CardProduct[] = customerProducts.map((sp) => ({
      id: sp.id,
      category: sp.category,
      isStatic: true,
      raw: sp,
      imageUrl: sp.imageUrl,
      accent: sp.accent,
      icon: sp.icon,
      deco: sp.deco,
      price: sp.price,
      rating: sp.rating,
      contactTone: sp.contactTone,
      badge: sp.badge,
      key: sp.key,
    }))

    return [...mapped, ...staticMapped]
  }, [fbProducts])

  const visible = useMemo(
    () => combinedProducts.filter((p) => filter === "all" || p.category === filter),
    [filter, combinedProducts],
  )

  const handleAddToCart = (p: CardProduct, productName: string, shopName: string, city: string) => {
    const stock = p.isStatic ? undefined : (p.raw as ShopProductData & { id: string }).stock
    const result = addToCart(
      {
        id: p.id,
        name: productName,
        price: p.price,
        imageUrl: p.imageUrl,
        stock,
      },
      p.isStatic ? "nazarat-direct" : (p.raw as ShopProductData & { id: string }).shopId,
      shopName,
      city,
    )

    if (result.ok) {
      toast.success(`${productName} ${m.addedToCart ?? "added to cart"}`)
    } else if (result.reason === "out_of_stock") {
      toast.error(m.outOfStock ?? "This item is out of stock.")
    } else {
      toast.error(
        (m.stockLimitReached ?? "You cannot add more than {n} of this item.").replace(
          "{n}",
          String(result.stock),
        ),
      )
    }
  }

  const handleShare = async (productId: string, productName: string) => {
    const shareUrl = `${window.location.origin}/product/${productId}`
    if (navigator.share) {
      try {
        await navigator.share({ title: productName, url: shareUrl })
        return
      } catch {
        /* ignore */
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl)
      toast.success(lang === "ar" ? "تم نسخ رابط المنتج" : "Product link copied")
    } catch {
      /* ignore */
    }
  }

  return (
    <section
      id="marketplace"
      className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24"
    >
      <Link
        href="/search"
        className="group mb-10 block overflow-hidden rounded-2xl border border-border"
      >
        <Image
          src="/banner-platform.jpg"
          alt={
            lang === "ar"
              ? "مستقبل تجارة النظارات يبدأ من هنا — منصة أردنية تجمع المحلات والموزعين"
              : "The future of the eyewear trade starts here — Jordan's marketplace for shops and distributors"
          }
          width={1942}
          height={809}
          sizes="(max-width: 1152px) 100vw, 1152px"
          className="h-auto w-full transition-transform duration-500 group-hover:scale-[1.02]"
        />
      </Link>

      <div className="mx-auto max-w-2xl text-center">
        <span className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-sm font-semibold uppercase tracking-wider text-primary">
          <Sparkles className="size-3.5" />
          {m.eyebrow}
        </span>
        <h2 className="mt-4 text-balance text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          {m.title}
        </h2>
        <p className="mt-4 text-pretty text-muted-foreground">{m.desc}</p>
      </div>

      <div className="mt-10 flex flex-wrap items-center justify-center gap-2">
        {(["all", "eyeglasses", "sunglasses", "contacts"] as Filter[]).map((f) => {
          const active = filter === f
          const label = f === "all" ? m.filters.all : m.categories[f as Category]
          return (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              aria-pressed={active}
              className={`rounded-full border px-4 py-2 text-sm font-medium transition-all duration-200 ${
                active
                  ? "border-primary bg-primary text-primary-foreground shadow-sm"
                  : "border-border bg-card text-foreground hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
              }`}
            >
              {label}
            </button>
          )
        })}
      </div>

      {loading ? (
        <div className="mt-10 flex justify-center py-20" role="status" aria-label="Loading products">
          <Loader2 className="size-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="mt-10 grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-5">
          {visible.map((p) => {
            let productName: string
            let productSpecs: string
            let productBrand: string
            let productShop: string
            let productCity: string
            let toneLabel: string | undefined

            const productsDict = m.products as Dict["marketplace"]["products"]
            const categoryLabel = p.isStatic
              ? m.categories[p.category as Category]
              : p.category

            if (p.isStatic) {
              const product = productsDict[p.key as keyof typeof productsDict] as {
                name: string
                specs: string
                brand: string
                shop: string
                city: string
              }
              productName = product.name
              productSpecs = product.specs
              productBrand = product.brand
              productShop = product.shop
              productCity = product.city
              const tones = m.contactTones as Record<string, string>
              toneLabel = p.contactTone != null ? tones[p.contactTone] : undefined
            } else {
              const raw = p.raw as ShopProductData & { id: string }
              productName = raw.name
              productSpecs = `${m.stockLabel ?? "Stock"}: ${raw.stock}`
              productBrand = m.independentShop ?? "Independent Shop"
              productShop = raw.shopName || (m.unknownShop ?? "Unknown Shop")
              productCity = raw.city || (m.unknownCity ?? "Unknown City")
            }

            const shopLink = p.isStatic ? "/#discover" : "/#marketplace"
            const isPremium = p.price > 80
            const isBudget = p.price > 0 && p.price <= 35

            return (
              <article
                key={p.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card transition-all duration-300 hover:-translate-y-1 hover:border-primary/20 hover:shadow-xl"
              >
                {/* ---------- Image ---------- */}
                <div className="relative">
                  <Link
                    href={`/product/${p.id}`}
                    className="block relative aspect-[4/5] overflow-hidden"
                    aria-label={productName}
                  >
                    {p.imageUrl ? (
                      <Image
                        src={p.imageUrl}
                        alt={productName}
                        fill
                        sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
                        referrerPolicy="no-referrer"
                        className="object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <div
                        className="absolute inset-0 flex items-center justify-center overflow-hidden"
                        style={{
                          backgroundImage: `linear-gradient(135deg, ${p.accent.from}, ${p.accent.to})`,
                        }}
                      >
                        {p.deco ? (
                          <p.deco
                            aria-hidden="true"
                            className="absolute -end-4 -bottom-4 size-28 text-foreground/10"
                            strokeWidth={1}
                          />
                        ) : null}
                        {p.icon ? (
                          <p.icon
                            aria-hidden="true"
                            className="relative size-16 text-foreground/75 drop-shadow-sm transition-transform duration-300 group-hover:scale-105"
                            strokeWidth={1.5}
                          />
                        ) : null}
                      </div>
                    )}

                    {/* Hover veil + view cue */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
                    <div className="absolute inset-x-0 bottom-0 flex translate-y-2 items-center justify-center p-3 opacity-0 transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-background/95 px-3 py-1.5 text-[11px] font-semibold text-foreground shadow-lg backdrop-blur">
                        <Eye className="size-3.5 text-primary" />
                        {lang === "ar" ? "عرض" : "View"}
                      </span>
                    </div>
                  </Link>

                  {/* Category + status chips (one line, top-start) */}
                  <div className="pointer-events-none absolute top-2.5 start-2.5 z-10 flex max-w-[calc(100%-3.25rem)] flex-wrap gap-1">
                    <span className="rounded-full bg-background/92 px-2 py-0.5 text-[10px] font-semibold text-foreground shadow-sm backdrop-blur">
                      {categoryLabel}
                    </span>
                    {isPremium ? (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-semibold text-white shadow-sm">
                        <Sparkles className="size-2.5" />
                        {lang === "ar" ? "فاخر" : "Premium"}
                      </span>
                    ) : isBudget ? (
                      <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-semibold text-white shadow-sm">
                        {lang === "ar" ? "مميز" : "Value"}
                      </span>
                    ) : null}
                  </div>

                  {/* Wishlist + share, top-end */}
                  <div className="absolute top-2.5 end-2.5 z-10 flex flex-col items-center gap-1 opacity-100 sm:opacity-0 sm:transition-opacity sm:duration-200 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                    <WishlistHeartButton
                      item={{
                        productId: p.id,
                        name: productName,
                        price: p.price,
                        imageUrl: p.imageUrl,
                        shopId: p.isStatic
                          ? "nazarat-direct"
                          : (p.raw as ShopProductData & { id: string }).shopId,
                        shopName: productShop,
                      }}
                      className="size-8 rounded-full border-border/60 bg-background/90 shadow-sm backdrop-blur"
                    />
                    <button
                      type="button"
                      onClick={() => handleShare(p.id, productName)}
                      className="inline-flex size-8 items-center justify-center rounded-full border border-border/60 bg-background/90 text-muted-foreground shadow-sm backdrop-blur transition hover:text-primary"
                      aria-label={lang === "ar" ? "مشاركة المنتج" : "Share product"}
                    >
                      <Share2 className="size-3.5" />
                    </button>
                  </div>

                  {/* Rating, bottom-start */}
                  <span className="absolute bottom-2.5 start-2.5 z-10 inline-flex items-center gap-1 rounded-full bg-background/92 px-2 py-0.5 text-[11px] font-semibold text-foreground shadow-sm backdrop-blur">
                    <Star className="size-2.5 fill-amber-400 text-amber-400" />
                    {p.rating.toFixed(1)}
                  </span>
                </div>

                {/* ---------- Body ---------- */}
                <div className="flex flex-1 flex-col gap-2 p-3 sm:p-3.5">
                  <div className="min-w-0">
                    <p className="truncate text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                      {productBrand}
                    </p>
                    <h3 className="mt-0.5 line-clamp-2 text-[13px] font-semibold leading-snug text-foreground sm:text-sm">
                      <Link href={`/product/${p.id}`} className="transition-colors hover:text-primary">
                        {productName}
                      </Link>
                    </h3>
                    <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{productSpecs}</p>
                    {toneLabel ? (
                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground/80">{toneLabel}</p>
                    ) : null}
                  </div>

                  {/* Shop + city */}
                  <div className="mt-auto flex items-center gap-1 text-[11px] text-muted-foreground">
                    <ShieldCheck className="size-3 shrink-0 text-primary" />
                    <span className="truncate">{productShop}</span>
                    <MapPin className="ms-0.5 size-2.5 shrink-0" />
                    <span className="truncate">{productCity}</span>
                  </div>

                  {/* Price + add */}
                  <div className="mt-1 flex items-center justify-between gap-2 border-t border-border pt-2.5">
                    <p className="min-w-0 text-[15px] font-bold tabular-nums tracking-tight text-foreground">
                      {p.price.toFixed(2)}{" "}
                      <span className="text-[10px] font-medium text-muted-foreground">JOD</span>
                    </p>
                    <div className="flex shrink-0 items-center gap-1">
                      <Link href={shopLink} aria-label={m.viewShop}>
                        <Button size="sm" variant="outline" className="size-8 rounded-lg p-0">
                          <Store className="size-3.5" />
                        </Button>
                      </Link>
                      <Button
                        size="sm"
                        onClick={() => handleAddToCart(p, productName, productShop, productCity)}
                        className="size-8 rounded-lg p-0"
                        aria-label={m.addToCart}
                      >
                        <ShoppingBag className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      <div className="mt-10 flex justify-center">
        <Link href="/search" className="inline-flex">
          <Button size="lg" variant="outline" className="h-auto rounded-xl px-5 py-2.5">
            {m.showMore}
          </Button>
        </Link>
      </div>
    </section>
  )
}
