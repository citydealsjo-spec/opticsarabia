import type { Metadata } from "next"
import { SiteHeader } from "@/components/site-header"
import { FaqView } from "./faq-view"

export const metadata: Metadata = {
  title: "FAQ · NazaratJO",
  description:
    "Frequently asked questions about ordering, delivery, payments, prescription glasses, returns and selling on NazaratJO.",
  alternates: { canonical: "/faq" },
}

export default function FaqPage() {
  return (
    <div className="min-h-screen bg-muted/30">
      <SiteHeader />
      <FaqView />
    </div>
  )
}
