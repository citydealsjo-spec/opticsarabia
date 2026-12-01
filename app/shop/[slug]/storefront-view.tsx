"use client"

import Link from "next/link"
import { ArrowLeft, MapPin, Package, ShoppingBag, Store } from "lucide-react"
import { Button } from "@/components/ui/button"
import { SiteHeader } from "@/components/site-header"
import { useLanguage } from "@/lib/i18n"
import { WhatsAppIcon } from "@/components/whatsapp-button"
import { waLink } from "@/lib/whatsapp"

export type StorefrontProduct = {
  id: string
  name: string
  price: number
  category: string
  imageUrl?: string
}

export type StorefrontShop = {
  slug: string
  name: string
  city: string
  about?: string
  whatsapp?: string
}

export function StorefrontView({
  shop,
  products,
  siteUrl,
}: {
  shop: StorefrontShop
  products: StorefrontProduct[]
  siteUrl: string
}) {
  const { t } = useLanguage()
  const wa = waLink(shop.whatsapp, t.whatsapp.greeting)

  return (
    <div className="min-h-screen bg-muted/30">
      <SiteHeader />

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
        <Link
          href="/search"
          className="mb-6 inline-flex items-center text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4 me-2 rtl:rotate-180" />
          {t.shop.browseMarketplace}
        </Link>

        {/* Storefront banner */}
        <div className="mb-10 overflow-hidden rounded-3xl border border-border bg-background shadow-sm">
          <div className="bg-gradient-to-br from-primary/90 via-primary to-primary/80 px-6 py-10 text-primary-foreground sm:px-12">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-4">
                <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary-foreground/15">
                  <Store className="size-7" />
                </span>
                <div>
                  <h1 className="text-3xl font-bold tracking-tight">{shop.name}</h1>
                  <p className="mt-1 flex items-center gap-1.5 text-primary-foreground/85">
                    <MapPin className="size-4" />
                    {shop.city || "Jordan"}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {wa ? (
                  <Button
                    variant="secondary"
                    render={
                      <a href={wa} target="_blank" rel="noopener noreferrer" aria-label={t.shop.whatsappLabel} />
                    }
                  >
                    <WhatsAppIcon className="size-4 mr-2" />
                    {t.shop.whatsappLabel}
                  </Button>
                ) : null}
                <span className="rounded-full bg-primary-foreground/15 px-3 py-1.5 text-sm font-medium">
                  {t.shop.productCount.replace("{n}", String(products.length))}
                </span>
              </div>
            </div>
          </div>
          {shop.about ? (
            <div className="px-6 py-6 sm:px-12">
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                {t.shop.aboutTitle}
              </h2>
              <p className="max-w-3xl text-pretty leading-relaxed text-foreground/90">
                {shop.about}
              </p>
            </div>
          ) : null}
        </div>

        {/* Products grid */}
        <div className="mb-4 flex items-center gap-2">
          <Package className="size-5 text-primary" />
          <h2 className="text-xl font-semibold">{t.shop.productsTitle}</h2>
        </div>

        {products.length === 0 ? (
          <div className="rounded-2xl border border-border bg-background p-12 text-center shadow-sm">
            <Package className="mx-auto mb-4 size-12 text-muted-foreground/40" />
            <h3 className="mb-1 text-lg font-semibold">{t.shop.noProducts}</h3>
            <p className="text-sm text-muted-foreground">{t.shop.noProductsDesc}</p>
            <Link href="/search" className="mt-6 inline-flex">
              <Button>
                <ShoppingBag className="size-4 mr-2" />
                {t.shop.browseMarketplace}
              </Button>
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {/* 2 cards per row on mobile, up to 4 on desktop */}
            {products.map((product) => (
              <Link
                key={product.id}
                href={`/product/${product.id}`}
                className="group overflow-hidden rounded-2xl border border-border bg-background shadow-sm transition-shadow hover:shadow-md"
              >
                <div className="relative aspect-square bg-muted">
                  {product.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={product.imageUrl}
                      alt={product.name}
                      className="h-full w-full object-cover transition-transform group-hover:scale-105"
                      referrerPolicy="no-referrer"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-muted to-muted/60">
                      <ShoppingBag className="size-10 text-muted-foreground/40" />
                    </div>
                  )}
                </div>
                <div className="p-4">
                  <h3 className="line-clamp-1 font-medium">{product.name}</h3>
                  <p className="mt-1 font-bold text-primary">
                    {product.price.toFixed(2)} <span className="text-xs font-medium">JOD</span>
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}

        <p className="mt-10 text-center text-xs text-muted-foreground" dir="ltr">
          {shop.name} · {siteUrl.replace(/^https?:\/\//, "")}/shop/{shop.slug}
        </p>
      </div>
    </div>
  )
}
