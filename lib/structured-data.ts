/**
 * schema.org JSON-LD builders — pure functions (tests/structured-data.test.ts).
 *
 * Rendered via <JsonLd> (components/structured-data.tsx):
 *  - product pages: Product + BreadcrumbList
 *  - root layout: Organization + WebSite
 *
 * AggregateRating is intentionally omitted: product ratings on the
 * storefront are curated catalog values, not real per-review aggregates.
 */

export type JsonLdObject = Record<string, unknown>

function ctx(type: string): JsonLdObject {
  return { "@context": "https://schema.org", "@type": type }
}

/** Product with a single Offer (price, currency, availability). */
export function productJsonLd(opts: {
  name: string
  description: string
  url: string
  price: number
  currency?: string
  availability?: "InStock" | "OutOfStock" | "PreOrder"
  image?: string
  sku?: string
  brand?: string
}): JsonLdObject {
  const product = ctx("Product")
  product.name = opts.name
  product.description = opts.description
  if (opts.image) product.image = opts.image
  if (opts.sku) product.sku = opts.sku
  if (opts.brand) product.brand = { "@type": "Brand", name: opts.brand }
  product.offers = {
    "@type": "Offer",
    url: opts.url,
    price: Number(opts.price.toFixed(2)),
    priceCurrency: opts.currency ?? "JOD",
    availability: `https://schema.org/${opts.availability ?? "InStock"}`,
  }
  return product
}

/** Breadcrumb trail (root first). */
export function breadcrumbJsonLd(crumbs: Array<{ name: string; url: string }>): JsonLdObject {
  const list = ctx("BreadcrumbList")
  list.itemListElement = crumbs.map((crumb, index) => ({
    "@type": "ListItem",
    position: index + 1,
    name: crumb.name,
    item: crumb.url,
  }))
  return list
}

/** Marketplace organization (root layout). */
export function organizationJsonLd(opts: {
  url: string
  name?: string
  logo?: string
}): JsonLdObject {
  const org = ctx("Organization")
  org.name = opts.name ?? "NazaratJO"
  org.url = opts.url
  if (opts.logo) org.logo = opts.logo
  org.description =
    "The marketplace connecting every optics shop, wholesaler, and customer in Jordan."
  return org
}

/** Website (root layout) with the site search action. */
export function webSiteJsonLd(opts: {
  url: string
  name?: string
}): JsonLdObject {
  const site = ctx("WebSite")
  site.name = opts.name ?? "NazaratJO"
  site.url = opts.url
  site.potentialAction = {
    "@type": "SearchAction",
    target: {
      "@type": "EntryPoint",
      urlTemplate: `${opts.url.replace(/\/$/, "")}/search?q={search_term_string}`,
    },
    "query-input": "required name=search_term_string",
  }
  return site
}

/** Serialize safely for a <script> tag (`</script>` cannot appear inside). */
export function serializeJsonLd(data: JsonLdObject): string {
  return JSON.stringify(data).replace(/</g, "\\u003c")
}
