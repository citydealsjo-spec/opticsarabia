"use client"

import { BadgeCheck, Headset, Smile, Truck } from "lucide-react"
import { useLanguage } from "@/lib/i18n"

const icons = [BadgeCheck, Truck, Smile, Headset]

/**
 * White stats band under the hero — the four credibility items from the
 * mockup: +320 authentic brands, 12 delivery services, +60K happy
 * customers, round-the-clock support. The support item has no number,
 * so its "value" is a short bold word instead (renders the same way).
 */
export function TrustBar() {
  const { t } = useLanguage()

  return (
    <section
      aria-label={t.stats[0]?.label ?? "trust"}
      className="mx-auto max-w-7xl px-4 pb-2 sm:px-6 lg:px-8"
    >
      <div className="grid grid-cols-2 gap-y-5 rounded-3xl bg-card px-4 py-6 shadow-lg shadow-brand-deep/8 ring-1 ring-border/70 sm:px-8 lg:grid-cols-4 lg:divide-x lg:divide-border/60 lg:py-7 rtl:lg:divide-x-reverse">
        {t.stats.map((stat, i) => {
          const Icon = icons[i] ?? BadgeCheck
          return (
            <div
              key={stat.label}
              className="flex items-center justify-center gap-3.5 lg:px-4"
            >
              <span className="flex flex-col leading-tight text-start">
                <span dir="ltr" className="text-xl font-extrabold tracking-tight text-brand-deep sm:text-2xl">
                  {stat.value}
                </span>
                <span className="mt-1 text-sm text-muted-foreground">{stat.label}</span>
              </span>
              <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <Icon className="size-5" aria-hidden="true" />
              </span>
            </div>
          )
        })}
      </div>
    </section>
  )
}
