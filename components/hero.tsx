"use client"

import Image from "next/image"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { useLanguage } from "@/lib/i18n"

/**
 * Hero matching the clearer mockup: compact split layout — copy on the
 * reading-start side (right in RTL), rounded photo on the other side,
 * eyebrow + gold-underlined headline + one teal CTA. No search pill
 * (search lives in the header).
 */
export function Hero() {
  const { t } = useLanguage()

  return (
    <section className="relative overflow-hidden bg-background">
      {/* soft warm wash behind the copy side */}
      <div
        aria-hidden="true"
        className="absolute inset-y-0 start-0 w-full bg-gradient-to-l from-brand-cream via-brand-cream/70 to-transparent ltr:bg-gradient-to-r"
      />

      <div className="relative mx-auto grid max-w-7xl items-center gap-8 px-4 py-8 sm:px-6 lg:grid-cols-2 lg:gap-12 lg:py-12 lg:px-8">
        {/* Copy */}
        <div className="text-center lg:text-start">
          <p className="flex items-center justify-center gap-3 text-sm font-semibold text-brand-gold lg:justify-start">
            <span aria-hidden="true" className="h-px w-8 bg-brand-gold/80" />
            {t.hero.eyebrow}
          </p>

          <h1 className="mt-4 text-balance text-3xl font-extrabold leading-[1.3] tracking-tight text-brand-deep sm:text-4xl lg:text-[2.9rem]">
            {t.hero.titleLead}
            <br />
            <span className="relative inline-block">
              {t.hero.titleHighlight}
              <span
                aria-hidden="true"
                className="absolute inset-x-1 -bottom-1.5 h-[3px] rounded-full bg-brand-gold/70 sm:-bottom-2"
              />
            </span>
          </h1>

          <p className="mx-auto mt-5 max-w-lg text-pretty text-base leading-relaxed text-foreground/70 sm:text-lg lg:mx-0">
            {t.hero.desc}
          </p>

          <Link
            href="/search"
            className="mt-7 inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-9 text-base font-bold text-primary-foreground shadow-lg shadow-primary/25 transition-colors hover:bg-primary/90"
          >
            {t.hero.ctaShop}
            <ArrowLeft className="size-5 rtl:rotate-180" aria-hidden="true" />
          </Link>
        </div>

        {/* Photo — rounded blob hugging the outer edge */}
        <div className="relative order-first lg:order-last">
          <div className="relative mx-auto aspect-[4/3] w-full max-w-xl overflow-hidden rounded-[2.5rem] shadow-xl shadow-brand-deep/10 lg:max-w-none lg:rounded-b-[5rem] lg:rounded-t-[2.5rem]">
            <Image
              src="/home-hero.png"
              alt=""
              fill
              priority
              sizes="(min-width: 1024px) 50vw, 100vw"
              className="object-cover"
            />
          </div>
          {/* decorative gold arc */}
          <span
            aria-hidden="true"
            className="absolute -top-3 end-6 hidden h-16 w-16 rounded-full border-2 border-brand-gold/60 lg:block"
          />
        </div>
      </div>
    </section>
  )
}
