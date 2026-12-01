import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { db } from "@/lib/firebase"
import { collection, doc, getDoc, getDocs, limit, orderBy, query } from "firebase/firestore"
import { customerProducts } from "@/lib/catalog-data"
import { translations } from "@/lib/translations"
import { normalizeVariants } from "@/lib/variants"
import { buildSearchIndex, type FirestoreProductInput } from "@/lib/search"
import { relatedProducts } from "@/lib/related"
import { RelatedProducts } from "@/components/related-products"
import { JsonLd } from "@/components/structured-data"
import { productJsonLd, breadcrumbJsonLd } from "@/lib/structured-data"
import { ProductDetail, type ProductDTO } from "./product-detail"

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://nazaratjo.vercel.app"

type Params = { id: string }

/** Resolve a static catalog product's localized name/brand/shop. */
function staticInfo(id: string, lang: "ar" | "en") {
  const product = customerProducts.find((p) => p.id === id)
  if (!product) return null
  const dict = translations[lang].marketplace.products as Record<
    string,
    { name: string; brand: string; shop: string; city: string; specs: string } | undefined
  >
  const info = dict[product.key]
  return {
    product,
    name: info?.name ?? product.key,
    brand: info?.brand ?? "NazaratJO",
    shop: info?.shop ?? "Nazarat Direct",
    city: info?.city ?? "Amman",
    specs: info?.specs ?? "",
  }
}

/** Care products (lens solutions, drops, cleaning kits) are never personalised. */
const CARE_PRODUCT_HINTS = ["محلول", "solution", "saline", "drops", "قطرة", "cleaning"]

/**
 * Static catalog products offer the eye-power form automatically: every frame
 * and every contact lens can be fitted to a prescription, except care/solution
 * items which have nothing to do with vision power. Labels are checked in both
 * languages so Arabic-only naming can't slip a solution through.
 */
function staticPrescriptionEligible(
  product: { category: string; prescription?: boolean },
  ...labels: string[]
) {
  if (product.prescription === true) return true
  if (!["eyeglasses", "sunglasses", "contacts"].includes(product.category)) return false
  const haystack = labels.join(" ").toLowerCase()
  return !CARE_PRODUCT_HINTS.some((hint) => haystack.includes(hint))
}

/** Fetch a Firestore product and map it to the DTO (public read via rules). */
async function fetchFirestoreProduct(id: string): Promise<ProductDTO | null> {
  try {
    const snap = await getDoc(doc(db, "products", id))
    if (!snap.exists()) return null
    const data = snap.data()
    return {
      id: snap.id,
      isStatic: false,
      name: String(data.name ?? id),
      price: Number(data.price ?? 0),
      category: String(data.category ?? "eyewear"),
      stock: typeof data.stock === "number" ? data.stock : 0,
      imageUrl: typeof data.imageUrl === "string" ? data.imageUrl : undefined,
      shopId: typeof data.shopId === "string" ? data.shopId : undefined,
      shopName: String(data.shopName ?? "Unknown Shop"),
      city: String(data.city ?? "Jordan"),
      rating: 5,
      variants: normalizeVariants(data.variants),
      prescription: data.prescription === true,
      lowStockThreshold: typeof data.lowStockThreshold === "number" ? data.lowStockThreshold : undefined,
    }
  } catch (error) {
    console.error(`[product] Failed to fetch ${id}:`, error)
    return null
  }
}

async function getProduct(id: string): Promise<ProductDTO | null> {
  const staticAr = staticInfo(id, "ar")
  if (staticAr) {
    const staticEn = staticInfo(id, "en")!
    return {
      id,
      isStatic: true,
      name: staticAr.name,
      nameEn: staticEn.name,
      price: staticAr.product.price,
      category: staticAr.product.category,
      stock: null, // platform-managed catalog
      imageUrl: staticAr.product.imageUrl,
      shopName: staticAr.shop,
      city: staticAr.city,
      rating: staticAr.product.rating,
      specs: staticAr.specs,
      accent: staticAr.product.accent,
      prescription: staticPrescriptionEligible(
        staticAr.product,
        staticAr.name,
        staticEn.name,
        staticAr.specs,
      ),
    }
  }
  return fetchFirestoreProduct(id)
}

/** Same-category recommendations (ranked by the unified search index). */
async function getRelatedProducts(id: string) {
  let firestoreProducts: FirestoreProductInput[] = []
  try {
    const snap = await getDocs(query(collection(db, "products"), orderBy("createdAt", "desc"), limit(500)))
    firestoreProducts = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Record<string, unknown>),
    })) as FirestoreProductInput[]
  } catch (error) {
    console.error("[product] Firestore unavailable for related items:", error)
    return []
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
  const viewed = index.find((entry) => entry.id === id)
  if (!viewed) return []
  return relatedProducts(index, viewed, 4)
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { id } = await params
  const product = await getProduct(id)

  if (!product) {
    return { title: "Product not found" }
  }

  const description = `Buy ${product.name} for ${product.price} JOD from ${product.shopName}${product.city ? ` in ${product.city}` : ""} on NazaratJO — Jordan's optics marketplace.`

  return {
    title: product.name,
    description,
    alternates: {
      canonical: `/product/${product.id}`,
    },
    openGraph: {
      title: `${product.name} · NazaratJO`,
      description,
      images: product.imageUrl ? [{ url: product.imageUrl }] : ["/hero-eyewear.png"],
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: `${product.name} · NazaratJO`,
      description,
      images: product.imageUrl ? [product.imageUrl] : ["/hero-eyewear.png"],
    },
    other: {
      "product:price:amount": String(product.price),
      "product:price:currency": "JOD",
    },
  }
}

export default async function ProductPage({ params }: { params: Promise<Params> }) {
  const { id } = await params
  const product = await getProduct(id)

  if (!product) {
    notFound()
  }

  const related = await getRelatedProducts(id)

  // schema.org structured data: the product itself + a breadcrumb trail.
  const productUrl = `${SITE_URL}/product/${product.id}`
  const categoryLabel =
    translations.ar.marketplace.categories[product.category as keyof typeof translations.ar.marketplace.categories] ?? product.category
  const productLd = productJsonLd({
    name: product.name,
    description: `${product.name} — ${product.price.toFixed(2)} JOD from ${product.shopName} on NazaratJO.`,
    url: productUrl,
    price: product.price,
    image: product.imageUrl,
    sku: product.id,
    ...(product.stock !== null && product.stock <= 0 ? { availability: "OutOfStock" as const } : {}),
  })
  const breadcrumbLd = breadcrumbJsonLd([
    { name: "NazaratJO", url: SITE_URL },
    { name: categoryLabel, url: `${SITE_URL}/category/${product.category}` },
    { name: product.name, url: productUrl },
  ])

  return (
    <>
      <JsonLd data={productLd} />
      <JsonLd data={breadcrumbLd} />
      <ProductDetail product={product} siteUrl={SITE_URL} />
      <div className="bg-muted/30 pb-12 px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-5xl">
          <RelatedProducts items={related} />
        </div>
      </div>
    </>
  )
}
