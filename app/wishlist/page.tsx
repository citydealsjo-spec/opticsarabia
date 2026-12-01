"use client"

import Link from "next/link"
import { Heart, Package, Trash2, ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { SiteHeader } from "@/components/site-header"
import { useLanguage } from "@/lib/i18n"
import { useWishlist } from "@/lib/wishlist-context"

/**
 * Standalone wishlist destination for the mobile tab bar. Reads the same
 * Firestore-backed `WishlistProvider` as the account page, so items stay in
 * sync; guests see the empty state with the sign-in nudge.
 */
export default function WishlistPage() {
  const { t, lang } = useLanguage()
  const w = t.wishlist
  const wishlist = useWishlist()

  return (
    <main className="min-h-screen bg-muted/30">
      <SiteHeader />
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Heart className="size-6 text-red-500" aria-hidden />
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {w.title}
            </h1>
            {wishlist.items.length > 0 ? (
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                {wishlist.items.length}
              </span>
            ) : null}
          </div>
          <Link
            href="/search"
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />
            {t.tabs.search}
          </Link>
        </div>

        {!wishlist.ready ? (
          <div
            className="rounded-2xl border border-border bg-background p-12 text-center text-muted-foreground"
            role="status"
          >
            …
          </div>
        ) : wishlist.items.length === 0 ? (
          <div className="rounded-2xl border border-border bg-background p-12 text-center">
            <Heart className="mx-auto mb-3 size-12 text-muted-foreground/30" aria-hidden />
            <p className="font-medium text-foreground">{w.empty}</p>
            <p className="mt-1 text-sm text-muted-foreground">{w.emptyHint}</p>
            <Link href="/search" className="mt-6 inline-block">
              <Button>{t.tabs.search}</Button>
            </Link>
          </div>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-background shadow-sm">
            {wishlist.items.map((item) => (
              <li key={item.productId} className="flex items-center gap-4 p-4 hover:bg-muted/10">
                <div className="size-16 shrink-0 overflow-hidden rounded-lg border border-border bg-muted">
                  {item.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="h-full w-full object-cover"
                      referrerPolicy="no-referrer"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Package className="size-6 text-muted-foreground/40" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/product/${item.productId}`}
                    className="line-clamp-1 font-medium hover:text-primary"
                  >
                    {lang === "en" && item.nameEn ? item.nameEn : item.name}
                  </Link>
                  <p className="text-sm text-muted-foreground">{item.shopName}</p>
                </div>
                <span className="whitespace-nowrap font-semibold">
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
    </main>
  )
}
