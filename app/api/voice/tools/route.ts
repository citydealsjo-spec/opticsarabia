import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { getDocs, collection, query, orderBy, limit } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { customerProducts } from "@/lib/catalog-data"
import { translations } from "@/lib/translations"
import { RateLimiter } from "@/lib/checkout-schema"
import {
  DEFAULT_FILTERS,
  buildSearchIndex,
  searchProducts,
  type FirestoreProductInput,
  type SearchSort,
  type SearchableProduct,
} from "@/lib/search"

export const runtime = "nodejs"

const limiter = new RateLimiter(60, 60 * 1000)

const bodySchema = z.object({
  name: z.literal("findProducts"),
  lang: z.enum(["ar", "en"]).default("ar"),
  args: z.object({
    query: z.string().max(100).default(""),
    category: z.enum(["eyeglasses", "sunglasses", "contacts", "accessories"]).optional(),
    minPrice: z.number().nonnegative().optional(),
    maxPrice: z.number().positive().optional(),
    sort: z.enum(["relevance", "price-asc", "price-desc", "rating", "newest"]).optional(),
    limit: z.number().int().min(1).max(6).optional(),
  }),
})

// Cache the merged index briefly so a voice conversation doesn't hit Firestore every turn.
let cache: { at: number; index: SearchableProduct[] } | null = null
const CACHE_MS = 60_000

async function getIndex(): Promise<SearchableProduct[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.index

  let firestoreProducts: FirestoreProductInput[] = []
  try {
    const snap = await getDocs(
      query(collection(db, "products"), orderBy("createdAt", "desc"), limit(500)),
    )
    firestoreProducts = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Record<string, unknown>),
    })) as FirestoreProductInput[]
  } catch (error) {
    console.error("[voice:tools] Firestore unavailable, using static catalog:", error)
  }

  type I18n = Record<string, { name: string; brand?: string; shop?: string; city?: string } | undefined>
  const index = buildSearchIndex(
    customerProducts,
    translations.ar.marketplace.products as I18n,
    translations.en.marketplace.products as I18n,
    firestoreProducts,
  )
  cache = { at: Date.now(), index }
  return index
}

function clientKey(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for")
  return fwd?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown"
}

/** POST /api/voice/tools  { name: "findProducts", lang, args } -> { products } */
export async function POST(req: NextRequest) {
  if (!limiter.allow(clientKey(req), Date.now())) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 })
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 })
  }
  const { args, lang } = parsed.data

  const index = await getIndex()
  const result = searchProducts(index, {
    ...DEFAULT_FILTERS,
    q: args.query,
    categories: args.category ? [args.category] : [],
    minPrice: args.minPrice,
    maxPrice: args.maxPrice,
    sort: (args.sort ?? "relevance") as SearchSort,
    page: 1,
    perPage: args.limit ?? 4,
  })

  const products = result.items.map((p) => ({
    id: p.id,
    name: lang === "ar" ? p.nameAr : p.nameEn,
    price: p.price,
    currency: "JOD",
    category: p.category,
    brand: p.brand,
    shop: p.shopName,
    city: p.city,
    inStock: p.inStock,
    rating: p.rating || undefined,
    imageUrl: p.imageUrl,
    url: `/product/${p.id}`,
  }))

  return NextResponse.json(
    { total: result.total, products },
    { headers: { "cache-control": "no-store" } },
  )
}
