"use client"

import Image from "next/image"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { useLanguage } from "@/lib/i18n"

/**
 * "أصالة تصنع الفرق" — deep-teal full-width banner: moody sunglasses photo
 * on the reading-end side, copy + brand wordmarks + gold outline CTA on
 * the start side (anchor #brands for the header nav).
 */
export function AppExperience() {
  const { t } = useLanguage()
  const b = t.brandBanner

  return (
    <section id="brands" className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="relative overflow-hidden rounded-[2rem] bg-brand-deep">
        {/* Photo — reading-end side, blended into the teal with a gradient */}
        <div className="absolute inset-y-0 end-0 w-[55%] sm:w-[50%]">
          <Image
            src="/home-brands.png"
            alt=""
            fill
            sizes="(min-width: 1024px) 50vw, 55vw"
            className="object-cover object-center"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-l from-transparent via-brand-deep/40 to-brand-deep ltr:bg-gradient-to-r"
          />
        </div>

        {/* Copy */}
        <div className="relative z-10 flex max-w-xl flex-col items-start gap-3.5 p-7 sm:p-10 lg:p-12">
          <p className="flex items-center gap-3 text-sm font-semibold text-brand-gold">
            <span aria-hidden="true" className="h-px w-8 bg-brand-gold/80" />
            {b.eyebrow}
          </p>
          <h2 className="text-balance text-2xl font-extrabold tracking-tight text-white sm:text-[1.8rem]">
            {b.title}
          </h2>
          <p className="text-pretty text-sm leading-relaxed text-white/75 sm:text-base">
            {b.desc}
          </p>

          {/* Brand wordmarks */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1">
            {b.brands.map((brand, i) => (
              <span
                key={brand}
                className={`text-white/85 ${i % 2 === 0 ? "font-serif text-lg italic" : "font-sans text-base font-bold tracking-wide"}`}
              >
                {brand}
              </span>
            ))}
          </div>

          <Link
            href="/search"
            className="mt-3 inline-flex h-11 items-center justify-center gap-2 rounded-full border-2 border-brand-gold px-7 text-sm font-bold text-brand-gold transition-colors hover:bg-brand-gold hover:text-accent-foreground"
          >
            {b.cta}
            <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  )
}
