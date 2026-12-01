"use client"

import Image from "next/image"
import { Quote, Star } from "lucide-react"
import { useLanguage } from "@/lib/i18n"

/**
 * AI-generated placeholder portraits (public/testimonial-*.png).
 * Swap the files (or the array) with real customer photos once available.
 */
const portraits = ["/testimonial-1.png", "/testimonial-2.png", "/testimonial-3.png"]

export function Testimonials() {
  const { t } = useLanguage()
  const tst = t.testimonials

  return (
    <section id="testimonials" className="border-y border-border bg-secondary/30">
      <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
        <div className="mx-auto max-w-2xl text-center">
          <span className="text-sm font-semibold uppercase tracking-wider text-primary">
            {tst.eyebrow}
          </span>
          <h2 className="mt-3 text-balance text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            {tst.title}
          </h2>
          <div className="mt-4 flex items-center justify-center gap-1" aria-hidden="true">
            {Array.from({ length: 5 }).map((_, i) => (
              <Star key={i} className="size-4 fill-accent text-accent" />
            ))}
          </div>
        </div>

        <div className="mt-14 grid gap-8 lg:grid-cols-3">
          {tst.cards.map((card, i) => (
            <figure
              key={card.name}
              className="relative flex flex-col rounded-3xl border border-border bg-card p-8 shadow-sm transition-shadow hover:shadow-lg"
            >
              <Quote className="size-8 text-primary/25 rtl:-scale-x-100" aria-hidden="true" />
              <blockquote className="mt-4 flex-1 text-pretty text-base leading-relaxed text-foreground">
                {card.quote}
              </blockquote>
              <div className="mt-5 flex items-center gap-1" aria-label="5 / 5">
                {Array.from({ length: 5 }).map((_, s) => (
                  <Star key={s} className="size-4 fill-accent text-accent" />
                ))}
              </div>
              <figcaption className="mt-5 flex items-center gap-4 border-t border-border pt-6">
                <span className="relative size-14 shrink-0 overflow-hidden rounded-full ring-2 ring-primary/20">
                  <Image
                    src={portraits[i] ?? portraits[0]}
                    alt=""
                    fill
                    sizes="56px"
                    className="object-cover"
                  />
                </span>
                <span>
                  <span className="block font-semibold text-foreground">{card.name}</span>
                  <span className="block text-sm text-muted-foreground">{card.role}</span>
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  )
}
