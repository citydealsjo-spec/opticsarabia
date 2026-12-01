"use client"
import { useMemo, useState } from "react"
import Image from "next/image"
import { Lock, Package, ArrowRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/lib/i18n"
import { wholesaleProducts, type Category } from "@/lib/catalog-data"

type Filter = "all" | Category

export function WholesaleCatalogSection() {
  const { t } = useLanguage()
  const w = t.wholesaleCatalog
  const [filter, setFilter] = useState<Filter>("all")

  const visible = useMemo(
    () =>
      wholesaleProducts.filter((p) => filter === "all" || p.category === filter),
    [filter]
  )

  const tierPrice = (
    unit: number,
    moq: number,
    tier: number,
    totalTiers: number,
  ) => {
    const ratio = 1 - (tier / totalTiers) * 0.18 // up to 18% off
    return Math.round(unit * ratio * 100) / 100
  }

  return (
    <section
      id="wholesale-catalog"
      className="relative overflow-hidden border-y border-border bg-foreground text-background"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-20 top-0 size-96 rounded-full bg-primary/30 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -left-24 size-80 rounded-full bg-accent/20 blur-3xl"
      />

      <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
        <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-end">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-background/20 bg-background/5 px-3 py-1 text-xs font-medium text-background/80 backdrop-blur">
              <Lock className="size-3" /> {w.lockBadge}
            </span>
            <span className="mt-4 block text-sm font-semibold uppercase tracking-wider text-accent">
              {w.eyebrow}
            </span>
            <h2 className="mt-2 text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
              {w.title}
            </h2>
            <p className="mt-4 text-pretty leading-relaxed text-background/75">
              {w.desc}
            </p>
          </div>
          <div className="flex items-start gap-3 rounded-xl border border-background/15 bg-background/5 p-3 text-xs text-background/75 backdrop-blur sm:max-w-xs">
            <Lock className="mt-0.5 size-4 shrink-0 text-accent" />
            <p>{w.applyNotice}</p>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-2">
          {(["all", "eyeglasses", "sunglasses", "contacts"] as Filter[]).map((f) => {
            const active = filter === f
            const label =
              f === "all" ? t.merchant.addProduct.replace("+ ", "") === "Add product" ? "All" : "الكل" : w.categories[f as Category]
            return (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`rounded-full border px-4 py-1.5 text-sm font-medium transition-colors ${
                  active
                    ? "border-accent bg-accent text-accent-foreground"
                    : "border-background/20 bg-background/5 text-background hover:border-accent hover:text-accent"
                }`}
              >
                {label}
              </button>
            )
          })}
        </div>

        {/* Wholesale grid */}
        <div className="mt-8 grid grid-cols-2 gap-5 lg:grid-cols-5">
          {visible.map((p) => {
            const Icon = p.icon
            const Deco = p.deco
            const product = w.products[p.key as keyof typeof w.products]
            const unitLabel =
              p.category === "contacts" ? w.unitBox : w.unitPiece
            const tiersCount = p.tiers
            const moqPrice = tierPrice(p.unitPrice, p.moq, 1, tiersCount)
            const bulkPrice = tierPrice(p.unitPrice, p.moq, tiersCount, tiersCount)

            return (
              <article
                key={p.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-background/15 bg-background/5 backdrop-blur transition-colors hover:border-accent/60"
              >
                {/* Visual */}
                <div className="relative flex items-center justify-center overflow-hidden aspect-[4/5]">
                  {p.imageUrl ? (
                    <Image
                      src={p.imageUrl}
                      alt={product.name}
                      fill
                      referrerPolicy="no-referrer"
                      className="object-cover transition-transform group-hover:scale-105"
                    />
                  ) : (
                    <>
                      {Deco ? (
                        <Deco
                          aria-hidden="true"
                          className="absolute -end-3 -bottom-3 size-24 text-foreground/15"
                          strokeWidth={1}
                        />
                      ) : null}
                      <Icon
                        aria-hidden="true"
                        className="relative size-16 text-foreground/85 drop-shadow-sm transition-transform group-hover:scale-105"
                        strokeWidth={1.5}
                      />
                    </>
                  )}
                  <span className="absolute top-2 end-2 inline-flex items-center gap-1 rounded-full bg-background px-2 py-0.5 text-[10px] font-semibold text-background">
                    <Package className="size-2.5" />
                    BULK
                  </span>
                </div>

                {/* Meta */}
                <div className="flex flex-1 flex-col p-3 sm:p-4">
                  <div className="flex-1">
                    <p className="text-[10px] font-medium uppercase tracking-wider text-background/60 truncate">
                      {w.supplier}
                    </p>
                    <h3 className="mt-1 text-sm font-semibold leading-snug text-background line-clamp-2">
                      {product.name}
                    </h3>
                    <p className="mt-1 text-xs text-background/65">
                      {product.supplier} · {product.specs}
                    </p>
                  </div>

                  {/* Price */}
                  <div className="mt-3 flex items-center gap-1 border-t pt-3">
                    <span className="text-lg font-bold tracking-tight text-background">
                      {bulkPrice.toFixed(2)} JOD
                    </span>
                    {tiersCount > 1 && (
                      <span className="text-xs font-medium text-accent">
                        from {moqPrice.toFixed(2)} JOD at MOQ
                      </span>
                    )}
                  </div>

                  {/* MOQ + Stock */}
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg border border-background/10 bg-background/5 p-2">
                      <p className="text-background/60">{w.moqLabel}</p>
                      <p className="mt-0.5 font-semibold text-background">
                        {p.moq} {unitLabel}
                      </p>
                    </div>
                    <div className="rounded-lg border border-background/10 bg-background/5 p-2">
                      <p className="text-background/60">{w.stockLabel}</p>
                      <p className="mt-0.5 font-semibold text-background">
                        {p.stock.toLocaleString()}
                      </p>
                    </div>
                  </div>

                  {/* CTA */}
                  <Button
                    size="sm"
                    variant="secondary"
                    className="mt-3 h-9 w-full justify-center"
                    render={<a href="#wholesalers" />}
                  >
                    {w.requestQuote}
                    <ArrowRight className="size-3 rtl:rotate-180" />
                  </Button>
                </div>
              </article>
            )
          })}
        </div>

        {/* Bottom CTA */}
        <div className="mt-12 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-background/15 bg-background/5 p-6 backdrop-blur">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-accent text-accent-foreground">
              <Lock className="size-4" />
            </span>
            <div>
              <p className="font-semibold text-background">
                {t.wholesaler.title}
              </p>
              <p className="text-xs text-background/65">{w.applyNotice}</p>
            </div>
          </div>
          <Button
            size="lg"
            variant="secondary"
            className="h-auto px-5 py-2.5"
            render={<a href="/vendor/register" />}
          >
            {t.wholesaler.applyBtn}
          </Button>
        </div>
      </div>
    </section>
  )
}