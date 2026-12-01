"use client"

import { CreditCard, Headset, MapPin, ShieldCheck, Truck } from "lucide-react"
import { useLanguage } from "@/lib/i18n"

const icons = [CreditCard, Headset, Truck, ShieldCheck, MapPin]

/**
 * "لماذا تختار نظاراتي؟" — five reassurance items in a white band with
 * faint dividers (mockup style): teal icon above a bold label + sub-line.
 */
export function HowItWorks() {
  const { t } = useLanguage()

  return (
    <section id="why" className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex items-center justify-center gap-4 text-center">
        <span aria-hidden="true" className="hidden h-px w-12 bg-brand-gold/70 sm:block" />
        <h2 className="text-balance text-2xl font-extrabold tracking-tight text-brand-deep sm:text-3xl">
          {t.whyUs.title}
        </h2>
        <span aria-hidden="true" className="hidden h-px w-12 bg-brand-gold/70 sm:block" />
      </div>

      <ul className="mt-8 grid grid-cols-2 gap-y-6 rounded-3xl bg-card px-4 py-7 shadow-sm ring-1 ring-border/60 sm:px-8 md:grid-cols-3 lg:grid-cols-5 lg:divide-x lg:divide-border/60 rtl:lg:divide-x-reverse">
        {t.whyUs.items.map((item, i) => {
          const Icon = icons[i] ?? ShieldCheck
          return (
            <li key={item.title} className="flex flex-col items-center gap-2 text-center lg:px-3">
              <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <span className="flex flex-col leading-tight">
                <span className="text-sm font-bold text-brand-deep">{item.title}</span>
                <span className="mt-1 text-xs text-muted-foreground">{item.desc}</span>
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
