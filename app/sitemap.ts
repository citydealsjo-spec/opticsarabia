import type { MetadataRoute } from "next"
import { db } from "@/lib/firebase"
import { collection, getDocs, limit, query } from "firebase/firestore"
import { customerProducts } from "@/lib/catalog-data"
import { LEGAL_DOCS } from "@/lib/legal-content"
import { normalizeShopProfile } from "@/lib/shops"

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://nazaratjo.vercel.app"

/** Public storefront slugs (best effort — failures just skip the entries). */
async function storefrontRoutes(): Promise<MetadataRoute.Sitemap> {
  try {
    const snap = await getDocs(query(collection(db, "shops"), limit(500)))
    return snap.docs
      .map((d) => normalizeShopProfile(d.data()))
      .filter((shop): shop is NonNullable<typeof shop> => shop !== null)
      .map((shop) => ({
        url: `${SITE_URL}/shop/${shop.slug}`,
        changeFrequency: "weekly" as const,
        priority: 0.6,
      }))
  } catch {
    return []
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: SITE_URL,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${SITE_URL}/#marketplace`,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/search`,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/category/eyeglasses`,
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/category/sunglasses`,
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/category/contacts`,
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/category/accessories`,
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/vendor/register`,
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: `${SITE_URL}/contact`,
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${SITE_URL}/faq`,
      changeFrequency: "monthly",
      priority: 0.5,
    },
    ...LEGAL_DOCS.map((doc) => ({
      url: `${SITE_URL}/legal/${doc.slug}`,
      changeFrequency: "monthly" as const,
      priority: 0.4,
    })),
  ]

  const productRoutes: MetadataRoute.Sitemap = customerProducts.map((p) => ({
    url: `${SITE_URL}/product/${p.id}`,
    changeFrequency: "weekly",
    priority: 0.7,
  }))

  const shops = await storefrontRoutes()

  return [...staticRoutes, ...productRoutes, ...shops]
}
