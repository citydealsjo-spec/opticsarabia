import { describe, it, expect } from "vitest"
import {
  productJsonLd,
  breadcrumbJsonLd,
  organizationJsonLd,
  webSiteJsonLd,
  serializeJsonLd,
} from "@/lib/structured-data"

describe("productJsonLd", () => {
  const product = productJsonLd({
    name: "Acetate Frame A",
    description: "A great frame",
    url: "https://nazaratjo.vercel.app/product/prod_1",
    price: 29.5,
    image: "https://example.com/img.jpg",
    sku: "prod_1",
    brand: "RayBan",
  })

  it("builds a schema.org Product with an Offer", () => {
    expect(product["@context"]).toBe("https://schema.org")
    expect(product["@type"]).toBe("Product")
    expect(product.name).toBe("Acetate Frame A")
    const offer = product.offers as Record<string, unknown>
    expect(offer.price).toBe(29.5)
    expect(offer.priceCurrency).toBe("JOD")
    expect(offer.availability).toBe("https://schema.org/InStock")
  })

  it("includes optional fields only when provided", () => {
    const bare = productJsonLd({
      name: "X",
      description: "Y",
      url: "https://x.test/p",
      price: 1,
    })
    expect("image" in bare).toBe(false)
    expect("sku" in bare).toBe(false)
    expect("brand" in bare).toBe(false)
  })

  it("supports out-of-stock availability", () => {
    const out = productJsonLd({
      name: "X",
      description: "Y",
      url: "https://x.test/p",
      price: 1,
      availability: "OutOfStock",
    })
    expect((out.offers as Record<string, unknown>).availability).toBe(
      "https://schema.org/OutOfStock",
    )
  })
})

describe("breadcrumbJsonLd", () => {
  it("lists crumbs in order with 1-based positions", () => {
    const crumb = breadcrumbJsonLd([
      { name: "Home", url: "https://nazaratjo.vercel.app" },
      { name: "Frames", url: "https://nazaratjo.vercel.app/category/eyeglasses" },
    ])
    expect(crumb["@type"]).toBe("BreadcrumbList")
    const items = crumb.itemListElement as Array<Record<string, unknown>>
    expect(items).toHaveLength(2)
    expect(items[0].position).toBe(1)
    expect(items[1].name).toBe("Frames")
  })
})

describe("organizationJsonLd / webSiteJsonLd", () => {
  it("brands the marketplace", () => {
    const org = organizationJsonLd({ url: "https://nazaratjo.vercel.app" })
    expect(org.name).toBe("NazaratJO")
    expect(org.url).toBe("https://nazaratjo.vercel.app")
  })
  it("exposes the site search action", () => {
    const site = webSiteJsonLd({ url: "https://nazaratjo.vercel.app/" })
    const action = site.potentialAction as Record<string, unknown>
    const target = action.target as Record<string, unknown>
    expect(target.urlTemplate).toBe("https://nazaratjo.vercel.app/search?q={search_term_string}")
  })
})

describe("serializeJsonLd", () => {
  it("escapes script-breaking characters", () => {
    const json = serializeJsonLd({ name: "</script><script>alert(1)</script>" })
    expect(json).not.toContain("</script>")
    expect(json).toContain("\\u003c")
    // Still valid JSON after unescaping the sequence back.
    expect(JSON.parse(json.replace(/\\u003c/g, "<")).name).toContain("</script>")
  })
})
