"use client"

import Image from "next/image"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { useLanguage } from "@/lib/i18n"

const cardImages = ["/home-lenses.png", "/home-eyeglasses.png", "/home-sunglasses2.png"]

/**
 * "تسوق حسب الفئة" — three wide split cards from the mockup: copy on the
 * reading-start side, photo filling the other half, outline CTA pill.
 */
export function CoreBenefits() {
  const { t } = useLanguage()

  return (
    <section id="categories" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex items-center justify-center gap-4 text-center">
        <span aria-hidden="true" className="hidden h-px w-12 bg-brand-gold/70 sm:block" />
        <h2 className="text-balance text-2xl font-extrabold tracking-tight text-brand-deep sm:text-3xl">
          {t.shopByCategory.title}
        </h2>
        <span aria-hidden="true" className="hidden h-px w-12 bg-brand-gold/70 sm:block" />
      </div>

      <div className="mt-9 grid gap-5 md:grid-cols-3">
        {t.shopByCategory.cards.map((card, i) => (
          <Link
            key={card.title}
            href="/search"
            className="group flex overflow-hidden rounded-3xl border border-border/70 bg-secondary/50 shadow-sm transition-shadow hover:shadow-xl hover:shadow-brand-deep/10"
          >
            {/* Copy — reading-start side */}
            <div className="flex w-[52%] flex-col items-start justify-center gap-2 p-4 sm:p-5">
              <h3 className="text-lg font-bold tracking-tight text-brand-deep sm:text-xl">
                {card.title}
              </h3>
              <p className="line-clamp-2 text-[13px] leading-relaxed text-muted-foreground">
                {card.desc}
              </p>
              <span className="mt-1.5 inline-flex items-center gap-1.5 rounded-full border border-primary/40 px-4 py-1.5 text-xs font-bold text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                {card.cta}
                <ArrowLeft className="size-3.5 rtl:rotate-180" aria-hidden="true" />
              </span>
            </div>
            {/* Photo — other half */}
            <div className="relative w-[48%] overflow-hidden">
              <Image
                src={cardImages[i]}
                alt=""
                fill
                sizes="(min-width: 768px) 25vw, 50vw"
                className="object-cover transition-transform duration-500 group-hover:scale-105"
              />
            </div>
          </Link>
        ))}
      </div>
    </section>
  )
}
