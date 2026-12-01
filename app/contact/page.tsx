import type { Metadata } from "next"
import { SiteHeader } from "@/components/site-header"
import { ContactForm } from "./contact-form"

export const metadata: Metadata = {
  title: "Contact us · NazaratJO",
  description:
    "Contact the NazaratJO team — order support, selling on the marketplace, wholesale partnerships.",
  alternates: { canonical: "/contact" },
}

export default function ContactPage() {
  return (
    <div className="min-h-screen bg-muted/30">
      <SiteHeader />
      <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6 lg:px-8">
        <ContactForm />
      </div>
    </div>
  )
}
