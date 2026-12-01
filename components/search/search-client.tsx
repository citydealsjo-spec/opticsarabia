"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Search, SlidersHorizontal, X, ShoppingBag, Star, MapPin, Package, ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/lib/i18n"
import { useCart } from "@/lib/cart-context"
import { WishlistHeartButton } from "@/components/wishlist/heart-button"
import {
  filtersToQuery,
  type Facets,
  type SearchFilters,
  type SearchableProduct,
} from "@/lib/search"

const inputClass =
  "w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"

type Props = {
  products: SearchableProduct[]
  facets: Facets
  total: number
  page: number
  pageCount: number
  filters: SearchFilters
  basePath?: string
  lockedCategory?: string
}

export function SearchClient({ products, facets, total, page, pageCount, filters, basePath = "/search", lockedCategory }: Props) {
  const router = useRouter()
  const { t, lang } = useLanguage()
  const s = t.search
  const [pending, startTransition] = useTransition()
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)

  const navigate = (next: SearchFilters) => {
    const params = filtersToQuery({ ...next, page: 1 })
    startTransition(() => router.push(`${basePath}${params.size ? `?${params.toString()}` : ""}`))
  }

  const toggleValue = (facet: "categories" | "brands" | "shops" | "cities" | "tones", value: string) => {
    const current = filters[facet]
    const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value]
    navigate({ ...filters, [facet]: next })
  }

  const activeCount =
    filters.categories.length +
    filters.brands.length +
    filters.shops.length +
    filters.cities.length +
    filters.tones.length +
    (filters.minPrice !== undefined || filters.maxPrice !== undefined ? 1 : 0) +
    (filters.inStockOnly ? 1 : 0) +
    (filters.minRating > 0 ? 1 : 0)

  const gotoPage = (p: number) => {
    const params = filtersToQuery({ ...filters, page: p })
    startTransition(() => router.push(`${basePath}?${params.toString()}`))
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" })
  }

  const facetGroups: Array<{ key: "categories" | "brands" | "shops" | "cities" | "tones"; label: string; options: Facets["categories"] }> = [
    { key: "categories", label: s.facetCategory, options: facets.categories },
    { key: "brands", label: s.facetBrand, options: facets.brands },
    { key: "shops", label: s.facetShop, options: facets.shops },
    { key: "cities", label: s.facetCity, options: facets.cities },
    { key: "tones", label: s.facetTone, options: facets.tones },
  ]

  const filterPanel = (
    <div className="space-y-5">
      {/* Price */}
      <div>
        <h3 className="text-sm font-semibold mb-2">{s.facetPrice}</h3>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={0}
            placeholder={s.min}
            defaultValue={filters.minPrice ?? ""}
            className={inputClass}
            onBlur={(e) => {
              const v = e.target.value === "" ? undefined : Number(e.target.value)
              navigate({ ...filters, minPrice: v !== undefined && Number.isFinite(v) && v >= 0 ? v : undefined })
            }}
            aria-label={s.min}
          />
          <span className="text-muted-foreground">—</span>
          <input
            type="number"
            min={0}
            placeholder={s.max}
            defaultValue={filters.maxPrice ?? ""}
            className={inputClass}
            onBlur={(e) => {
              const v = e.target.value === "" ? undefined : Number(e.target.value)
              navigate({ ...filters, maxPrice: v !== undefined && Number.isFinite(v) && v >= 0 ? v : undefined })
            }}
            aria-label={s.max}
          />
        </div>
      </div>

      {/* Availability + rating */}
      <div>
        <h3 className="text-sm font-semibold mb-2">{s.facetAvailability}</h3>
        <label className="flex items-center gap-2 text-sm cursor-pointer mb-2">
          <input
            type="checkbox"
            checked={filters.inStockOnly}
            onChange={() => navigate({ ...filters, inStockOnly: !filters.inStockOnly })}
            className="size-4 accent-primary"
          />
          {s.inStockOnly}
        </label>
        <div className="flex flex-wrap gap-1.5">
          {[0, 3, 4, 4.5].map((rating) => (
            <button
              key={rating}
              type="button"
              onClick={() => navigate({ ...filters, minRating: rating })}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                filters.minRating === rating
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background hover:bg-muted"
              }`}
            >
              {rating === 0 ? s.anyRating : `${rating}+ ★`}
            </button>
          ))}
        </div>
      </div>

      {/* Value facets */}
      {facetGroups.map(({ key, label, options }) => {
        const locked = key === "categories" && lockedCategory
        if (locked || options.length === 0) return null
        return (
          <div key={key}>
            <h3 className="text-sm font-semibold mb-2">{label}</h3>
            <ul className="space-y-1.5 max-h-44 overflow-y-auto">
              {options.slice(0, 30).map((option) => {
                const checked = filters[key].includes(option.value)
                return (
                  <li key={option.value}>
                    <label className="flex items-center gap-2 text-sm cursor-pointer hover:text-foreground">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleValue(key, option.value)}
                        className="size-4 accent-primary"
                      />
                      <span className="flex-1 truncate">{option.value}</span>
                      <span className="text-xs text-muted-foreground">{option.count}</span>
                    </label>
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}

      {activeCount > 0 && (
        <Button variant="outline" size="sm" className="w-full" onClick={() => navigate({ ...filters, categories: [], brands: [], shops: [], cities: [], tones: [], minPrice: undefined, maxPrice: undefined, inStockOnly: false, minRating: 0 })}>
          <X className="size-4" />
          {s.clearFilters}
        </Button>
      )}
    </div>
  )

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {filters.q ? (
              <>
                {s.resultsFor} <span className="text-primary">“{filters.q}”</span>
              </>
            ) : (
              s.title
            )}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {s.resultsCount.replace("{n}", String(total))}
            {pending ? ` · ${s.updating}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="lg:hidden" onClick={() => setMobileFiltersOpen((v) => !v)}>
            <SlidersHorizontal className="size-4" />
            {s.filters}
            {activeCount > 0 ? ` (${activeCount})` : ""}
          </Button>
          <select
            value={filters.sort}
            onChange={(e) => navigate({ ...filters, sort: e.target.value as SearchFilters["sort"] })}
            className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm focus:border-primary focus:outline-none"
            aria-label={s.sortLabel}
          >
            <option value="relevance">{s.sortRelevance}</option>
            <option value="price-asc">{s.sortPriceAsc}</option>
            <option value="price-desc">{s.sortPriceDesc}</option>
            <option value="rating">{s.sortRating}</option>
            <option value="newest">{s.sortNewest}</option>
          </select>
        </div>
      </div>

      <div className="grid lg:grid-cols-[260px_1fr] gap-8">
        {/* Sidebar */}
        <aside className={`${mobileFiltersOpen ? "block" : "hidden"} lg:block`}>
          <div className="bg-background rounded-2xl border border-border p-5 lg:sticky lg:top-24">
            {filterPanel}
          </div>
        </aside>

        {/* Results */}
        <div>
          {products.length === 0 ? (
            <div className="bg-background rounded-2xl border border-border p-16 text-center">
              <Search className="size-12 mx-auto text-muted-foreground/40 mb-4" />
              <h2 className="text-lg font-semibold mb-2">{s.noResults}</h2>
              <p className="text-sm text-muted-foreground mb-6">{s.noResultsDesc}</p>
              <Button
                variant="outline"
                onClick={() =>
                  navigate({ ...filters, q: "", categories: [], brands: [], shops: [], cities: [], tones: [], minPrice: undefined, maxPrice: undefined, inStockOnly: false, minRating: 0 })
                }
              >
                {s.clearFilters}
              </Button>
            </div>
          ) : (
            <>
              {/* 2 cards per row on mobile, up to 4 on desktop (3 while
                  the filter sidebar is squeezed in at lg) */}
              <ul className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-4">
                {products.map((product) => (
                  <li key={product.id}>
                    <SearchProductCard product={product} lang={lang} />
                  </li>
                ))}
              </ul>

              {pageCount > 1 && (
                <nav className="flex items-center justify-center gap-2 mt-10" aria-label={s.pagination}>
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => gotoPage(page - 1)}>
                    <ChevronLeft className="size-4" />
                    {s.prev}
                  </Button>
                  <span className="text-sm text-muted-foreground px-2">
                    {page} / {pageCount}
                  </span>
                  <Button variant="outline" size="sm" disabled={page >= pageCount} onClick={() => gotoPage(page + 1)}>
                    {s.next}
                    <ChevronRight className="size-4" />
                  </Button>
                </nav>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function SearchProductCard({ product, lang }: { product: SearchableProduct; lang: "ar" | "en" }) {
  const { t } = useLanguage()
  const m = t.marketplace
  const { addToCart } = useCart()
  const [adding, setAdding] = useState(false)

  const name = lang === "ar" ? product.nameAr : product.nameEn

  const handleAdd = async () => {
    setAdding(true)
    try {
      const result = addToCart(
        {
          id: product.id,
          name,
          price: product.price,
          imageUrl: product.imageUrl,
          stock: product.stock,
        },
        product.shopId,
        product.shopName,
        product.city ?? "",
      )
      if (result.ok) {
        toast.success(`${name} — ${m.addedToCart ?? "added to cart"}`)
      } else if (result.reason === "out_of_stock") {
        toast.error(m.outOfStock ?? "This item is out of stock.")
      } else {
        toast.error(
          (m.stockLimitReached ?? "You cannot add more than {n} of this item.").replace(
            "{n}",
            String(result.stock ?? ""),
          ),
        )
      }
    } finally {
      setAdding(false)
    }
  }

  return (
    <div className="group bg-background rounded-2xl border border-border overflow-hidden flex flex-col h-full transition-shadow hover:shadow-md">
      <Link href={`/product/${product.id}`} className="block relative aspect-4/3 bg-muted/40">
        {product.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={product.imageUrl}
            alt={name}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center">
            <Package className="size-10 text-muted-foreground/40" />
          </span>
        )}
        {!product.inStock && (
          <span className="absolute top-2 start-2 rounded-full bg-destructive/90 text-destructive-foreground text-xs font-semibold px-2.5 py-1">
            {m.outOfStockLabel ?? "Out of stock"}
          </span>
        )}
        <div className="absolute top-2 end-2">
          <WishlistHeartButton
            item={{
              productId: product.id,
              name: product.nameAr,
              nameEn: product.nameEn,
              price: product.price,
              imageUrl: product.imageUrl,
              shopId: product.shopId,
              shopName: product.shopName,
            }}
          />
        </div>
      </Link>

      <div className="p-4 flex flex-col gap-2 flex-1">
        <Link href={`/product/${product.id}`} className="font-medium leading-snug line-clamp-2 hover:text-primary">
          {name}
        </Link>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          {product.rating > 0 && (
            <span className="inline-flex items-center gap-1">
              <Star className="size-3.5 fill-amber-400 text-amber-400" />
              {product.rating.toFixed(1)}
            </span>
          )}
          <span className="inline-flex items-center gap-1 truncate">
            <MapPin className="size-3.5 shrink-0" />
            {product.shopName}
            {product.city ? ` · ${product.city}` : ""}
          </span>
        </div>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
          <span className="font-bold text-lg">{product.price.toFixed(2)} JOD</span>
          <Button size="sm" onClick={handleAdd} disabled={adding || !product.inStock}>
            <ShoppingBag className="size-4" />
            {m.addToCart ?? "Add to cart"}
          </Button>
        </div>
      </div>
    </div>
  )
}
