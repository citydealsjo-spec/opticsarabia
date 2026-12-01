import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getDocs, collection, query, orderBy, limit } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { customerProducts } from "@/lib/catalog-data"
import { translations } from "@/lib/translations"
import { SiteHeader } from "@/components/site-header"
import { SearchClient } from "@/components/search/search-client"
import {
  buildSearchIndex,
  computeFacets,
  isCategorySlug,
  parseSearchFilters,
  searchProducts,
  type FirestoreProductInput,
} from "@/lib/search"

export const dynamic = "force-dynamic"

type Params = { slug: string }
type SearchParams = Record<string, string | string[] | undefined>

const CATEGORY_TITLES: Record<string, { ar: string; en: string; descAr: string; descEn: string }> = {
  eyeglasses: {
    ar: "النظارات الطبية",
    en: "Eyeglasses",
    descAr: "إطارات طبية للرجال والنساء والأطفال من نظّاراتيين موثوقين في الأردن.",
    descEn: "Prescription frames from verified opticians across Jordan.",
  },
  sunglasses: {
    ar: "النظارات الشمسية",
    en: "Sunglasses",
    descAr: "نظارات شمسية أصلية بحماية UV من أفضل الماركات.",
    descEn: "Authentic sunglasses with UV protection from top brands.",
  },
  contacts: {
    ar: "العدسات اللاصقة",
    en: "Contact Lenses",
    descAr: "عدسات لاصقة شفافة وملونة يومية وشهرية ومحاليل العناية.",
    descEn: "Daily & monthly contact lenses, transparent and colored, plus care solutions.",
  },
  accessories: {
    ar: "الإكسسوارات",
    en: "Accessories",
    descAr: "علب النظارات وأقمشة التنظيف والإكسسوارات.",
    descEn: "Cases, cleaning cloths and eyewear accessories.",
  },
}

export async function generateStaticParams() {
  return Object.keys(CATEGORY_TITLES).map((slug) => ({ slug }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { slug } = await params
  const meta = CATEGORY_TITLES[slug]
  if (!meta) return { title: "Not found" }
  return {
    title: `${meta.ar} | ${meta.en} — NazaratJO`,
    description: meta.descAr,
    alternates: { canonical: `/category/${slug}` },
    openGraph: {
      title: `${meta.ar} · ${meta.en} — NazaratJO`,
      description: meta.descAr,
      type: "website",
    },
  }
}

export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<Params>
  searchParams: Promise<SearchParams>
}) {
  const { slug } = await params
  if (!isCategorySlug(slug)) notFound()
  const meta = CATEGORY_TITLES[slug]

  const resolved = await searchParams
  const urlParams = new URLSearchParams()
  for (const [key, value] of Object.entries(resolved)) {
    const single = Array.isArray(value) ? value[0] : value
    if (single) urlParams.set(key, single)
  }
  const filters = { ...parseSearchFilters(urlParams), categories: [slug] }

  let firestoreProducts: FirestoreProductInput[] = []
  try {
    const snap = await getDocs(query(collection(db, "products"), orderBy("createdAt", "desc"), limit(500)))
    firestoreProducts = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })) as FirestoreProductInput[]
  } catch (error) {
    console.error("[category] Firestore unavailable, serving catalog only:", error)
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

  return (
    <main className="min-h-screen bg-muted/30">
      <SiteHeader />
      <div className="bg-primary/5 border-b border-border/60">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <h1 className="text-3xl font-bold tracking-tight">{meta.ar}</h1>
          <p className="text-muted-foreground mt-2">{meta.descAr}</p>
        </div>
      </div>
      <SearchClient
        products={result.items}
        facets={facets}
        total={result.total}
        page={result.page}
        pageCount={result.pageCount}
        filters={filters}
        basePath={`/category/${slug}`}
        lockedCategory={slug}
      />
    </main>
  )
}
