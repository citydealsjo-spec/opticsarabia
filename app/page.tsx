import { SiteHeader } from "@/components/site-header"
import { Hero } from "@/components/hero"
import { TrustBar } from "@/components/trust-bar"
import { CoreBenefits } from "@/components/core-benefits"
import { HowItWorks } from "@/components/how-it-works"
import { FeaturedSection } from "@/components/featured-section"
import { AppExperience } from "@/components/app-experience"
import { CtaFooter } from "@/components/cta-footer"

/**
 * Landing page flow — replica of the clearer mockup (top → bottom):
 *   1. SiteHeader      — logo, nav (الرئيسية active), header search, user/cart
 *   2. Hero            — split: copy + eyebrow + gold underline + تسوق الآن,
 *                        rounded photo on the other side
 *   3. Stats band      — +320 brands · 12 delivery · +60K customers · support
 *   4. Categories      — تسوق حسب الفئة (3 split cards)
 *   5. Why us          — لماذا تختار نظاراتي؟ (5 reassurance items)
 *   6. Latest products — أحدث المنتجات + عرض الكل, rating/price cards,
 *                        wishlist hearts, scroll arrows
 *   7. Brands banner   — أصالة تصنع الفرق (#brands anchor, gold CTA)
 *   8. Final CTA       — Amman skyline + انضم الآن
 *   9. Footer          — deep teal: logo, links, socials, copyright
 */
export default function Page() {
  return (
    <main className="min-h-screen bg-background">
      <SiteHeader />
      <Hero />
      <TrustBar />
      <CoreBenefits />
      <HowItWorks />
      <FeaturedSection />
      <AppExperience />
      <CtaFooter />
    </main>
  )
}
