import { NextRequest, NextResponse } from "next/server"
import { getDocs, collection, query, orderBy, limit } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { customerProducts } from "@/lib/catalog-data"
import { translations } from "@/lib/translations"
import { buildSearchIndex, suggestProducts, type FirestoreProductInput } from "@/lib/search"

export const runtime = "nodejs"

/** GET /api/search/suggest?q=…&lang=ar|en — header autocomplete. */
export async function GET(req: NextRequest) {
  const url = new URL(req.url)
  const q = (url.searchParams.get("q") ?? "").slice(0, 100)
  const lang = url.searchParams.get("lang") === "en" ? "en" : "ar"

  if (q.trim().length < 2) {
    return NextResponse.json({ suggestions: [] }, { headers: { "cache-control": "no-store" } })
  }

  let firestoreProducts: FirestoreProductInput[] = []
  try {
    const snap = await getDocs(query(collection(db, "products"), orderBy("createdAt", "desc"), limit(500)))
    firestoreProducts = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })) as FirestoreProductInput[]
  } catch (error) {
    // Public read should work; fall back to the static catalog on failure.
    console.error("[search:suggest] Firestore unavailable:", error)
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

  return NextResponse.json(
    { suggestions: suggestProducts(index, q, 6, lang) },
    { headers: { "cache-control": "no-store" } },
  )
}
