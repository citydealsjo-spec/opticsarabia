"use client"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { collection, getDocs, limit, query, where } from "firebase/firestore"
import { ArrowLeft, ChevronLeft, ChevronRight, Heart, ShoppingBag, Star } from "lucide-react"
import { db } from "@/lib/firebase"
import { useLanguage } from "@/lib/i18n"
import { useWishlist } from "@/lib/wishlist-context"
import { customerProducts } from "@/lib/catalog-data"

type FeaturedCard = {
  id: string
  name: string
  price: number
  imageUrl?: string
  shopName?: string
  city?: string
  rating?: number
  /** icon fallback when there is no image */
  icon: typeof ShoppingBag
  accent?: { from: string; to: string }
  href: string
}

/**
 * Curated fallback: 5 showcase items from the static catalog, used while
 * no featured products exist in Firestore yet — one mockup-style row.
 */
const FALLBACK_IDS = ["eg-1", "eg-3", "sg-1", "sg-2", "cl-1"]

/** Curated fallback cards built from the static showcase catalog. */
function buildFallbackCards(dict: Record<string, { name: string; shop: string; city: string }>): FeaturedCard[] {
  const cards: FeaturedCard[] = []
  for (const pid of FALLBACK_IDS) {
    const p = customerProducts.find((c) => c.id === pid)
    if (!p) continue
    const meta = dict[p.key]
    cards.push({
      id: p.id,
      name: meta?.name ?? p.key,
      price: p.price,
      imageUrl: p.imageUrl,
      shopName: meta?.shop,
      city: meta?.city,
      rating: p.rating,
      icon: p.icon,
      accent: p.accent,
      href: "/search",
    })
  }
  return cards
}

/** "99.00 د.أ" / "JOD 99.00" — mockup shows two decimals. */
function formatPrice(price: number, lang: string): string {
  const n = price.toFixed(2)
  return lang === "ar" ? `${n} د.أ` : `${n} JOD`
}

/** Five gold stars, filled up to the rounded rating. */
function Stars({ rating }: { rating: number }) {
  const filled = Math.round(rating)
  return (
    <span className="flex items-center gap-1" aria-hidden="true">
      <span className="flex">
        {[0, 1, 2, 3, 4].map((i) => (
          <Star
            key={i}
            className={`size-3.5 ${i < filled ? "fill-brand-gold text-brand-gold" : "fill-border text-border"}`}
          />
        ))}
      </span>
      <span className="text-xs font-semibold text-foreground/70">{rating.toFixed(1)}</span>
    </span>
  )
}

export function FeaturedSection() {
  const { t, lang, dir } = useLanguage()
  const wishlist = useWishlist()
  const [products, setProducts] = useState<FeaturedCard[] | null>(null)
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({})
  const rowRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    getDocs(query(collection(db, "products"), where("featured", "==", true), limit(10)))
      .then((snap) => {
        if (cancelled) return
        const fetched: FeaturedCard[] = []
        snap.forEach((doc) => {
          const data = doc.data()
          const price = Number(data.price ?? 0)
          if (!Number.isFinite(price) || price <= 0) return
          const rating = Number(data.rating ?? 0)
          fetched.push({
            id: doc.id,
            name: String(data.name ?? doc.id).slice(0, 120),
            price,
            imageUrl: typeof data.imageUrl === "string" ? data.imageUrl : undefined,
            shopName: typeof data.shopName === "string" ? data.shopName : undefined,
            city: typeof data.city === "string" ? data.city : undefined,
            rating: Number.isFinite(rating) && rating > 0 ? rating : undefined,
            icon: ShoppingBag,
            href: `/product/${doc.id}`,
          })
        })
        if (fetched.length === 0) {
          // New database / nothing curated yet — fall back to the showcase
          // catalog so the landing page never renders an empty grid.
          const dict = t.marketplace.products as unknown as Record<
            string,
            { name: string; shop: string; city: string }
          >
          setProducts(buildFallbackCards(dict))
        } else {
          setProducts(fetched)
        }
      })
      .catch((error) => {
        console.error("[featured] Failed to load featured products:", error)
        if (!cancelled) setProducts([])
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!products || products.length === 0) return null

  /** One "page" of cards, following the reading direction. */
  const scrollRow = (forward: boolean) => {
    const el = rowRef.current
    if (!el) return
    const factor = dir === "rtl" ? -1 : 1
    const sign = (forward ? 1 : -1) * factor
    el.scrollBy({ left: sign * el.clientWidth * 0.85, behavior: "smooth" })
  }

  return (
    <section id="featured" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      {/* Title centered; "view all" pinned to the reading-end edge */}
      <div className="relative flex items-center justify-center gap-4 text-center">
        <span aria-hidden="true" className="hidden h-px w-12 bg-brand-gold/70 sm:block" />
        <h2 className="text-balance text-2xl font-extrabold tracking-tight text-brand-deep sm:text-3xl">
          {t.featured.title}
        </h2>
        <span aria-hidden="true" className="hidden h-px w-12 bg-brand-gold/70 sm:block" />
        <Link
          href="/search"
          className="absolute end-0 flex items-center gap-1.5 text-sm font-bold text-primary hover:underline"
        >
          <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
          {t.featured.viewAll}
        </Link>
      </div>

      {/* Card row — horizontally scrollable with mockup-style edge arrows */}
      <div className="relative mt-9">
        <button
          type="button"
          onClick={() => scrollRow(dir !== "rtl")}
          aria-label={t.featured.viewAll}
          className="absolute start-0 top-1/2 z-10 flex size-9 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card text-brand-deep shadow-lg transition-colors hover:bg-primary hover:text-primary-foreground max-sm:hidden"
        >
          <ChevronRight className="size-5 rtl:rotate-180" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => scrollRow(dir === "rtl")}
          aria-label={t.featured.viewAll}
          className="absolute end-0 top-1/2 z-10 flex size-9 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card text-brand-deep shadow-lg transition-colors hover:bg-primary hover:text-primary-foreground max-sm:hidden"
        >
          <ChevronLeft className="size-5 rtl:rotate-180" aria-hidden="true" />
        </button>

        <div
          ref={rowRef}
          className="flex snap-x gap-4 overflow-x-auto pb-2 sm:gap-5 [scrollbar-width:thin]"
        >
          {products.slice(0, 10).map((product) => {
            const inWishlist = wishlist.has(product.id)
            return (
              <Link
                key={product.id}
                href={product.href}
                className="group flex w-[46%] min-w-[46%] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-brand-deep/10 sm:w-[31%] sm:min-w-[31%] lg:w-[calc((100%-4*1.25rem)/5)] lg:min-w-[calc((100%-4*1.25rem)/5)]"
              >
                <div className="relative aspect-[4/3.4] overflow-hidden bg-secondary/40">
                  {/* accent tile behind the photo — shows through while the
                      image loads, and takes over if it fails to load */}
                  <div
                    className="absolute inset-0 flex items-center justify-center"
                    style={{
                      background: `linear-gradient(135deg, ${product.accent?.from ?? "oklch(0.96 0.02 220)"}, ${product.accent?.to ?? "oklch(0.82 0.05 215)"})`,
                    }}
                  >
                    <product.icon className="size-14 text-white/70" aria-hidden="true" />
                  </div>
                  {product.imageUrl && !failedImages[product.id] && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={product.imageUrl}
                      alt={product.name}
                      className="relative h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      onError={() =>
                        setFailedImages((f) => ({ ...f, [product.id]: true }))
                      }
                    />
                  )}
                  <button
                    type="button"
                    aria-label={t.tabs.wishlist}
                    aria-pressed={inWishlist}
                    onClick={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      void wishlist.toggle({
                        productId: product.id,
                        name: product.name,
                        price: product.price,
                        imageUrl: product.imageUrl,
                        shopId: "",
                        shopName: product.shopName ?? "",
                      })
                    }}
                    className="absolute top-2.5 end-2.5 flex size-8 items-center justify-center rounded-full bg-card/90 text-foreground/60 shadow-md transition-colors hover:text-primary"
                  >
                    <Heart
                      className={`size-4 ${inWishlist ? "fill-red-500 text-red-500" : ""}`}
                      aria-hidden="true"
                    />
                  </button>
                </div>
                <div className="flex flex-1 flex-col gap-1.5 p-3.5 text-start sm:p-4">
                  <h3 className="line-clamp-1 text-sm font-bold text-brand-deep">
                    {product.name}
                  </h3>
                  {product.shopName && (
                    <p className="line-clamp-1 text-xs text-muted-foreground">
                      {product.shopName}
                    </p>
                  )}
                  {typeof product.rating === "number" && <Stars rating={product.rating} />}
                  <p className="mt-auto pt-1 text-sm font-bold text-foreground/90">
                    {formatPrice(product.price, lang)}
                  </p>
                </div>
              </Link>
            )
          })}
        </div>
      </div>
    </section>
  )
}
