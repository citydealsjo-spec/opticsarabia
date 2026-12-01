import type { Metadata } from "next"
import { getDocs, collection, query, orderBy, limit } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { customerProducts } from "@/lib/catalog-data"
import { translations } from "@/lib/translations"
import { SiteHeader } from "@/components/site-header"
import { SearchClient } from "@/components/search/search-client"
import {
  buildSearchIndex,
  computeFacets,
  parseSearchFilters,
  priceBounds,
  searchProducts,
  type FirestoreProductInput,
} from "@/lib/search"

export const dynamic = "force-dynamic"

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://nazaratjo.vercel.app"

type SearchParams = Record<string, string | string[] | undefined>

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<SearchParams>
}): Promise<Metadata> {
  const params = new URLSearchParams()
  const resolved = await searchParams
  for (const [key, value] of Object.entries(resolved)) {
    const single = Array.isArray(value) ? value[0] : value
    if (single) params.set(key, single)
  }
  const q = params.get("q")
  return {
    title: q ? `${q} — بحث | Search` : "تصفّح النظارات والعدسات | Browse eyewear",
    description: q
      ? `نتائج البحث عن "${q}" في سوق نظّارات جو — نظارات طبية وشمسية وعدسات لاصقة من محلات موثوقة في الأردن.`
      : "تصفّح النظارات الطبية والشمسية والعدسات اللاصقة من نظّاراتيين موثوقين في كل الأردن، وصفِّ حسب الفئة والماركة والسعر والمدينة.",
    alternates: { canonical: "/search" },
  }
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const resolved = await searchParams
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(resolved)) {
    const single = Array.isArray(value) ? value[0] : value
    if (single) params.set(key, single)
  }

  const filters = parseSearchFilters(params)

  // Firestore products (public read) — fail soft to the static catalog.
  let firestoreProducts: FirestoreProductInput[] = []
  try {
    const snap = await getDocs(query(collection(db, "products"), orderBy("createdAt", "desc"), limit(500)))
    firestoreProducts = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Record<string, unknown>),
    })) as FirestoreProductInput[]
  } catch (error) {
    console.error("[search] Firestore unavailable, serving catalog only:", error)
  }

  const index = buildSearchIndex(
    customerProducts,
    translations.ar.marketplace.products as Record<
      string,
      { name: string; brand?: string; shop?: string; city?: string } | undefined
    >,
    translations.en.marketplace.products as Record<
      string,
      { name: string; brand?: string; shop?: string; city?: string } | undefined
    >,
    firestoreProducts,
  )

  const result = searchProducts(index, filters)
  const facets = computeFacets(index, filters)
  const bounds = priceBounds(index)
  void bounds

  return (
    <main className="min-h-screen bg-muted/30">
      <SiteHeader />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "WebSite",
            name: "NazaratJO",
            url: SITE_URL,
            potentialAction: {
              "@type": "SearchAction",
              target: `${SITE_URL}/search?q={search_term_string}`,
              "query-input": "required name=search_term_string",
            },
          }),
        }}
      />
      <SearchClient
        products={result.items}
        facets={facets}
        total={result.total}
        page={result.page}
        pageCount={result.pageCount}
        filters={filters}
      />
    </main>
  )
}
