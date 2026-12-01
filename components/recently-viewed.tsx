"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Clock, ShoppingBag } from "lucide-react"
import { useLanguage } from "@/lib/i18n"
import { readRecentEntries, type RecentEntry } from "@/lib/recently-viewed"

/**
 * "Recently viewed" section for the homepage. Purely local (per-browser
 * localStorage) — renders nothing until the buyer has viewed products.
 */
export function RecentlyViewed() {
  const { t, lang } = useLanguage()
  const [entries, setEntries] = useState<RecentEntry[] | null>(null)

  useEffect(() => {
    // localStorage only exists on the client; read once on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- rehydrating a persisted local list, same pattern as the cart
    setEntries(readRecentEntries())
  }, [])

  if (!entries || entries.length === 0) return null

  return (
    <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <div className="mb-8">
        <p className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1 text-xs font-medium text-primary">
          <Clock className="size-3.5" aria-hidden />
          {t.recent.title}
        </p>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          {t.recent.title}
        </h2>
      </div>

      {/* 2 cards per row on mobile, up to 4 on desktop */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {entries.slice(0, 4).map((entry) => (
          <Link
            key={entry.id}
            href={`/product/${entry.id}`}
            className="group overflow-hidden rounded-2xl border border-border bg-background shadow-sm transition-shadow hover:shadow-md"
          >
            <div className="relative aspect-square bg-muted">
              {entry.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={entry.imageUrl}
                  alt={lang === "en" && entry.nameEn ? entry.nameEn : entry.name}
                  className="h-full w-full object-cover transition-transform group-hover:scale-105"
                  referrerPolicy="no-referrer"
                  loading="lazy"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  <ShoppingBag className="size-10 text-muted-foreground/40" />
                </div>
              )}
            </div>
            <div className="p-4">
              <h3 className="line-clamp-1 font-medium">
                {lang === "en" && entry.nameEn ? entry.nameEn : entry.name}
              </h3>
              <p className="mt-1 font-bold text-primary">
                {entry.price.toFixed(2)} <span className="text-xs font-medium">JOD</span>
              </p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  )
}
