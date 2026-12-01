"use client"

import Link from "next/link"
import { CircleHelp } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/lib/i18n"
import { FAQ_GROUPS } from "@/lib/faq-content"

export function FaqView() {
  const { t, lang } = useLanguage()

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-10 text-center">
        <span className="mb-4 inline-flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <CircleHelp className="size-6" />
        </span>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t.faq.title}</h1>
        <p className="mx-auto mt-3 max-w-xl text-pretty text-muted-foreground">{t.faq.subtitle}</p>
      </div>

      <div className="space-y-8">
        {FAQ_GROUPS.map((group) => (
          <section key={group.id} aria-labelledby={`faq-group-${group.id}`}>
            <h2
              id={`faq-group-${group.id}`}
              className="mb-4 text-lg font-semibold text-foreground"
            >
              {lang === "ar" ? group.titleAr : group.titleEn}
            </h2>
            <div className="space-y-3">
              {group.items.map((item) => (
                <details
                  key={item.qEn}
                  className="group rounded-2xl border border-border bg-background px-5 py-4 shadow-sm"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium text-foreground select-none [&::-webkit-details-marker]:hidden">
                    <span>{lang === "ar" ? item.qAr : item.qEn}</span>
                    <span
                      className="text-lg leading-none text-muted-foreground transition-transform group-open:rotate-45"
                      aria-hidden
                    >
                      +
                    </span>
                  </summary>
                  <p className="mt-3 border-t border-border pt-3 text-sm leading-relaxed text-muted-foreground">
                    {lang === "ar" ? item.aAr : item.aEn}
                  </p>
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="mt-12 rounded-2xl border border-border bg-background p-8 text-center shadow-sm">
        <h2 className="text-lg font-semibold">{t.faq.contactCta}</h2>
        <Link href="/contact" className="mt-4 inline-flex">
          <Button>{t.contact.title}</Button>
        </Link>
      </div>
    </div>
  )
}
