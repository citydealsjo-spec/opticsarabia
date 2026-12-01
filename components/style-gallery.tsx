"use client"

import Image from "next/image"
import Link from "next/link"
import { useLanguage } from "@/lib/i18n"

/**
 * Marketing lookbook: three brand posters (sunglasses, tinted lenses,
 * prescription) shown at their natural aspect ratio so the baked-in
 * artwork copy is never cropped.
 */
const looks = [
  {
    src: "/look-sunglasses.jpg",
    w: 2000,
    h: 2000,
    alt: {
      ar: "إطلالة نظارات شمسية عصرية — عيش اللحظة واترك لاطلالتك أن تتحدت",
      en: "A modern sunglasses look — live the moment in style",
    },
  },
  {
    src: "/look-lenses.jpg",
    w: 1122,
    h: 1402,
    alt: {
      ar: "لون جديد واطلالة مختلفة مع العدسات الملوّنة",
      en: "A new colour and a different look with tinted lenses",
    },
  },
  {
    src: "/look-optical.jpg",
    w: 2000,
    h: 2000,
    alt: {
      ar: "نظارة طبية بتصميم أنيق ورؤية واضحة كل يوم",
      en: "Prescription frames with an elegant design and a clear view",
    },
  },
]

const sizes = "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"

export function StyleGallery() {
  const { t, lang } = useLanguage()

  return (
    <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
      <div className="mx-auto max-w-2xl text-center">
        <span className="text-sm font-semibold uppercase tracking-wider text-primary">
          {t.lookbook.eyebrow}
        </span>
        <h2 className="mt-3 text-balance text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          {t.lookbook.title}
        </h2>
        <p className="mt-4 text-pretty text-muted-foreground">{t.lookbook.desc}</p>
      </div>

      <div className="mt-10 grid grid-cols-1 items-start gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {looks.map((look) => (
          <Link
            key={look.src}
            href="/search"
            className="group block overflow-hidden rounded-2xl border border-border bg-muted shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl"
          >
            <Image
              src={look.src}
              alt={lang === "ar" ? look.alt.ar : look.alt.en}
              width={look.w}
              height={look.h}
              sizes={sizes}
              className="h-auto w-full transition-transform duration-500 group-hover:scale-105"
            />
          </Link>
        ))}
      </div>
    </section>
  )
}
