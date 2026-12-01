import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { db } from "@/lib/firebase"
import { doc, getDoc, collection, query, where, orderBy, limit, getDocs } from "firebase/firestore"
import { normalizeShopProfile, type ShopProfile } from "@/lib/shops"
import { StorefrontView, type StorefrontProduct } from "./storefront-view"

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://nazaratjo.vercel.app"

type Params = { slug: string }

/**
 * Resolve a storefront by slug.
 *  1. `/shop/<uid>` — direct doc get on shops/{uid} (keyed by owner uid).
 *  2. `/shop/<slug>` — lookup by the human-readable `slug` field.
 */
async function resolveShop(slug: string): Promise<{ shop: ShopProfile; uid: string } | null> {
  try {
    // Direct uid lookup first (links from product pages use uids).
    const direct = await getDoc(doc(db, "shops", slug))
    if (direct.exists()) {
      const profile = normalizeShopProfile(direct.data())
      if (profile) return { shop: profile, uid: direct.id }
    }

    // Human-readable slug lookup.
    const bySlug = await getDocs(
      query(collection(db, "shops"), where("slug", "==", slug), limit(1)),
    )
    const found = bySlug.docs.find((d) => normalizeShopProfile(d.data()))
    if (found) {
      return { shop: normalizeShopProfile(found.data())!, uid: found.id }
    }
    return null
  } catch (error) {
    console.error(`[shop] Failed to resolve slug "${slug}":`, error)
    return null
  }
}

/** Fetch the shop's products (public read via rules). */
async function fetchShopProducts(shopUid: string): Promise<StorefrontProduct[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, "products"),
        where("shopId", "==", shopUid),
        orderBy("createdAt", "desc"),
        limit(60),
      ),
    )
    return snap.docs
      .map((d): StorefrontProduct | null => {
        const data = d.data()
        const price = Number(data.price ?? 0)
        if (!Number.isFinite(price) || price <= 0) return null
        const product: StorefrontProduct = {
          id: d.id,
          name: String(data.name ?? d.id).slice(0, 200),
          price,
          category: typeof data.category === "string" ? data.category : "eyewear",
          imageUrl: typeof data.imageUrl === "string" ? data.imageUrl : undefined,
        }
        return product
      })
      .filter((p): p is StorefrontProduct => p !== null)
  } catch (error) {
    console.error(`[shop] Failed to load products for ${shopUid}:`, error)
    return []
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { slug } = await params
  const resolved = await resolveShop(slug)
  if (!resolved) return { title: "Shop not found" }
  const { shop } = resolved
  const description = `${shop.name}${shop.city ? ` — ${shop.city}` : ""} on NazaratJO${
    shop.about ? `: ${shop.about.slice(0, 120)}` : ", Jordan's optics marketplace."
  }`
  return {
    title: `${shop.name} · NazaratJO`,
    description,
    alternates: { canonical: `/shop/${shop.slug}` },
    openGraph: {
      title: `${shop.name} · NazaratJO`,
      description,
      type: "website",
    },
  }
}

export default async function ShopPage({ params }: { params: Promise<Params> }) {
  const { slug } = await params
  const resolved = await resolveShop(slug)
  if (!resolved) notFound()

  const products = await fetchShopProducts(resolved.uid)

  return (
    <StorefrontView
      shop={resolved.shop}
      products={products}
      siteUrl={SITE_URL}
    />
  )
}
