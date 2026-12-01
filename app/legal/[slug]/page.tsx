import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { FileText } from "lucide-react"
import { SiteHeader } from "@/components/site-header"
import { LEGAL_DOCS, getLegalDoc } from "@/lib/legal-content"

type Params = { slug: string }

export function generateStaticParams() {
  return LEGAL_DOCS.map((doc) => ({ slug: doc.slug }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { slug } = await params
  const doc = getLegalDoc(slug)
  if (!doc) return { title: "Not found" }
  return {
    title: `${doc.titleAr} | ${doc.titleEn} — NazaratJO`,
    description: `${doc.titleAr} — ${doc.titleEn} على منصة نظّارات جو.`,
    alternates: { canonical: `/legal/${doc.slug}` },
  }
}

export default async function LegalPage({ params }: { params: Promise<Params> }) {
  const { slug } = await params
  const doc = getLegalDoc(slug)
  if (!doc) notFound()

  return (
    <main className="min-h-screen bg-muted/30">
      <SiteHeader />
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-background rounded-2xl border border-border shadow-sm p-8 sm:p-12">
          <div className="flex items-center gap-3 mb-2">
            <FileText className="size-6 text-primary" />
            <h1 className="text-3xl font-bold tracking-tight" dir="rtl">{doc.titleAr}</h1>
          </div>
          <p className="text-lg text-muted-foreground mb-1">{doc.titleEn}</p>
          <p className="text-xs text-muted-foreground mb-8" dir="rtl">
            {doc.updatedAr} · {doc.updatedEn}
          </p>

          <div className="space-y-8">
            {doc.sections.map((section) => (
              <section key={section.id} id={section.id}>
                <h2 className="text-lg font-semibold mb-3" dir="rtl">
                  {section.titleAr}
                </h2>
                <h3 className="text-sm font-medium text-muted-foreground mb-3">{section.titleEn}</h3>
                <div className="space-y-3">
                  {section.bodyAr.map((paragraph, i) => (
                    <p key={`ar-${i}`} className="text-sm leading-7 text-foreground/90" dir="rtl">
                      {paragraph}
                    </p>
                  ))}
                  {section.bodyEn.map((paragraph, i) => (
                    <p key={`en-${i}`} className="text-sm leading-6 text-muted-foreground border-t border-border/40 pt-3">
                      {paragraph}
                    </p>
                  ))}
                </div>
              </section>
            ))}
          </div>

          <div className="mt-10 pt-6 border-t border-border flex flex-wrap gap-4 text-sm">
            {LEGAL_DOCS.filter((d) => d.slug !== doc.slug).map((d) => (
              <Link key={d.slug} href={`/legal/${d.slug}`} className="text-primary hover:underline">
                {d.titleAr} | {d.titleEn}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </main>
  )
}
