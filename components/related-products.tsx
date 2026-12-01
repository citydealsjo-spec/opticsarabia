"use client"

import Link from "next/link"
import { useLanguage } from "@/lib/i18n"
import type { RelatedItem } from "@/lib/related"
import { placeholderGradient, visualsFor } from "@/lib/product-visuals"

/**
 * "You may also like" section for the product page. Items are ranked
 * server-side (lib/related.ts); this component only renders them
 * bilingually.
 */
export function RelatedProducts({ items }: { items: RelatedItem[] }) {
  const { t, lang } = useLanguage()

  if (items.length === 0) return null

  return (
    <section className="mt-12">
      <h2 className="text-xl font-semibold tracking-tight text-foreground mb-6">
        {t.related.title}
      </h2>
      {/* 2 cards per row on mobile, up to 4 on desktop */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((item) => {
          const { icon: Icon, deco: Deco } = visualsFor(item.category)
          return (
            <Link
              key={item.id}
              href={`/product/${item.id}`}
              className="group overflow-hidden rounded-2xl border border-border bg-background shadow-sm transition-shadow hover:shadow-md"
            >
              <div className="relative aspect-square overflow-hidden">
                {item.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.imageUrl}
                    alt={lang === "ar" ? item.nameAr : item.nameEn}
                    className="h-full w-full object-cover transition-transform group-hover:scale-105"
                    referrerPolicy="no-referrer"
                    loading="lazy"
                  />
                ) : (
                  <div
                    className="flex h-full w-full items-center justify-center overflow-hidden"
                    style={{ backgroundImage: placeholderGradient(item.category) }}
                    aria-hidden
                  >
                    {Deco ? (
                      <Deco
                        className="absolute -end-5 -bottom-5 size-28 text-foreground/10"
                        strokeWidth={1}
                      />
                    ) : null}
                    <Icon
                      className="relative size-16 text-foreground/70 transition-transform duration-300 group-hover:scale-105"
                      strokeWidth={1.25}
                    />
                  </div>
                )}
                {!item.inStock ? (
                  <span className="absolute inset-x-0 bottom-0 bg-background/90 py-1 text-center text-xs font-medium text-muted-foreground backdrop-blur">
                    {t.marketplace.outOfStockLabel}
                  </span>
                ) : null}
              </div>
              <div className="p-4">
                <h3 className="line-clamp-1 font-medium">
                  {lang === "ar" ? item.nameAr : item.nameEn}
                </h3>
                <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{item.shopName}</p>
                <p className="mt-1 font-bold text-primary">
                  {item.price.toFixed(2)} <span className="text-xs font-medium">JOD</span>
                </p>
              </div>
            </Link>
          )
        })}
      </div>
    </section>
  )
}
