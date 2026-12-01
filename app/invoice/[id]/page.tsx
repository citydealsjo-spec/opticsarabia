"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { doc, getDoc } from "firebase/firestore"
import { ArrowLeft, Eye, Printer, Store } from "lucide-react"
import { auth, db } from "@/lib/firebase"
import { onAuthStateChanged } from "firebase/auth"
import { Button } from "@/components/ui/button"
import { SiteHeader } from "@/components/site-header"
import { useLanguage } from "@/lib/i18n"
import { formatPrescriptionSummary, type PrescriptionInput } from "@/lib/prescription"
import { invoiceNumber, formatInvoiceDate, sellerDisplayName, orderDateMs } from "@/lib/invoice"
import { STATIC_SHOP_ID } from "@/lib/checkout-schema"
import { GOVERNORATE_KEYS, type Governorate } from "@/lib/shipping"

type InvoiceLine = {
  id: string
  name: string
  price: number
  quantity: number
  prescription?: PrescriptionInput
}

type InvoiceOrder = {
  id: string
  shopId: string
  buyerName: string
  buyerPhone: string
  buyerAddress: string
  governorate?: string
  items: InvoiceLine[]
  subtotal?: number
  discount?: number
  shippingFee?: number
  total: number
  refundedAmount?: number
  status: string
  paymentMethod?: string
  createdAt: { seconds: number; nanoseconds: number } | null
}

type LoadState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; order: InvoiceOrder; sellerName: string }

function statusBadgeClass(status: string): string {
  switch (status) {
    case "delivered":
      return "bg-green-100 text-green-800"
    case "confirmed":
      return "bg-blue-100 text-blue-800"
    case "shipped":
      return "bg-indigo-100 text-indigo-800"
    case "out_for_delivery":
      return "bg-cyan-100 text-cyan-800"
    case "pending_payment":
      return "bg-violet-100 text-violet-800"
    case "cancelled":
      return "bg-red-100 text-red-800"
    default:
      return "bg-yellow-100 text-yellow-800"
  }
}

/**
 * Print-ready bilingual invoice for one shop order. Access is guarded by
 * Firestore rules themselves: only the buyer, the owning shop or an admin
 * can read the order document.
 */
export default function InvoicePage() {
  const params = useParams<{ id: string }>()
  const orderId = typeof params?.id === "string" ? params.id : ""
  const { t, lang } = useLanguage()
  const i = t.invoice

  const [state, setState] = useState<LoadState>({ kind: "loading" })

  useEffect(() => {
    let cancelled = false

    // onAuthStateChanged fires the listener with the current session state
    // right away, so all order access decisions live inside the listener.
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (cancelled) return
      if (!orderId) {
        setState({ kind: "error", message: i.notFound })
        return
      }
      if (!user) {
        setState({ kind: "error", message: i.noAccess })
        return
      }
      try {
        // Rules allow the buyer, the owning shop, or an admin to read it.
        const snap = await getDoc(doc(db, "orders", orderId))
        if (!snap.exists()) {
          if (!cancelled) setState({ kind: "error", message: i.notFound })
          return
        }
        const order = { id: snap.id, ...(snap.data() as Omit<InvoiceOrder, "id">) }
        // Public storefront name when available (shops/{shopId} is public).
        let sellerName = sellerDisplayName(order.shopId, null)
        if (order.shopId !== STATIC_SHOP_ID) {
          try {
            const shopSnap = await getDoc(doc(db, "shops", order.shopId))
            const name = shopSnap.data()?.name
            if (typeof name === "string" && name) sellerName = sellerDisplayName(order.shopId, name)
          } catch {
            /* fall back to the raw shop id */
          }
        }
        if (!cancelled) setState({ kind: "ready", order, sellerName })
      } catch (error) {
        console.error("[invoice] Failed to load order:", error)
        if (!cancelled) setState({ kind: "error", message: i.noAccess })
      }
    })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [orderId, i.notFound, i.noAccess])

  if (state.kind === "loading") {
    return (
      <main className="min-h-screen bg-muted/30">
        <SiteHeader />
        <div className="max-w-3xl mx-auto px-4 py-12 text-center text-muted-foreground" role="status">
          {i.loading}
        </div>
      </main>
    )
  }

  if (state.kind === "error") {
    return (
      <main className="min-h-screen bg-muted/30">
        <SiteHeader />
        <div className="max-w-3xl mx-auto px-4 py-12">
          <div className="rounded-2xl border border-border bg-background p-12 text-center">
            <p className="text-muted-foreground">{state.message}</p>
            <Button variant="outline" className="mt-6 print:hidden">
              <Link href="/account" className="inline-flex items-center gap-1.5">
                <ArrowLeft className="size-4" />
                {i.back}
              </Link>
            </Button>
          </div>
        </div>
      </main>
    )
  }

  const { order, sellerName } = state
  const gov = order.governorate
  const governorateLabel =
    gov && (GOVERNORATE_KEYS as readonly string[]).includes(gov)
      ? t.shipping.governorates[gov as Governorate]
      : null
  const createdAtMs = orderDateMs(order.createdAt)

  return (
    <main className="min-h-screen bg-muted/30 print:bg-background">
      <div className="print:hidden">
        <SiteHeader />
      </div>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 print:px-0 print:py-0">
        {/* Actions */}
        <div className="flex items-center justify-between mb-6 print:hidden">
          <Button variant="outline" size="sm">
            <Link href="/account" className="inline-flex items-center gap-1.5">
              <ArrowLeft className="size-4" />
              {i.back}
            </Link>
          </Button>
          <Button size="sm" onClick={() => window.print()}>
            <Printer className="size-4" />
            {i.print}
          </Button>
        </div>

        {/* Invoice sheet */}
        <div className="bg-background rounded-2xl border border-border shadow-sm p-6 sm:p-10 print:rounded-none print:border-0 print:shadow-none">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-border pb-6">
            <div>
              <div className="flex items-center gap-2 text-primary font-bold text-xl">
                <Store className="size-5" aria-hidden />
                NazaratJO
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                nazaratjo.com — Jordan&apos;s optics marketplace
              </p>
            </div>
            <div className="sm:text-end">
              <h1 className="text-lg font-bold">{i.title}</h1>
              <p className="font-mono text-sm text-muted-foreground" dir="ltr">
                {invoiceNumber(order.id)}
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                {i.date}: {formatInvoiceDate(createdAtMs, lang)}
              </p>
              <span
                className={`mt-2 inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${statusBadgeClass(order.status)}`}
              >
                {t.tracking.statuses[order.status as keyof typeof t.tracking.statuses] ??
                  order.status.toUpperCase()}
              </span>
            </div>
          </div>

          {/* Parties */}
          <div className="grid sm:grid-cols-2 gap-6 py-6 border-b border-border">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                {i.seller}
              </h2>
              <p className="font-medium">{sellerName}</p>
            </div>
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                {i.buyer}
              </h2>
              <p className="font-medium">{order.buyerName}</p>
              <p className="text-sm text-muted-foreground" dir="ltr">
                {order.buyerPhone}
              </p>
              <p className="text-sm text-muted-foreground">{order.buyerAddress}</p>
              {governorateLabel ? (
                <p className="text-sm text-muted-foreground">
                  {i.governorate}: {governorateLabel}
                </p>
              ) : null}
            </div>
          </div>

          {/* Lines */}
          <table className="w-full text-sm py-6 border-b border-border">
            <thead>
              <tr className="text-start text-xs uppercase tracking-wider text-muted-foreground">
                <th className="py-2 text-start font-semibold">{i.item}</th>
                <th className="py-2 text-center font-semibold">{i.qty}</th>
                <th className="py-2 text-end font-semibold">{i.unitPrice}</th>
                <th className="py-2 text-end font-semibold">{i.lineTotal}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {order.items.map((line) => (
                <tr key={line.id}>
                  <td className="py-2.5 pe-2">
                    <span className="font-medium">{line.name}</span>
                    {line.prescription ? (
                      <span className="ms-1 inline-flex max-w-full items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 align-middle text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                        <Eye className="size-3 shrink-0" aria-hidden />
                        {line.prescription.mode === "contact"
                          ? t.prescription.attachedLater
                          : `${i.rx}: ${formatPrescriptionSummary(line.prescription)}`}
                      </span>
                    ) : null}
                  </td>
                  <td className="py-2.5 text-center tabular-nums">{line.quantity}</td>
                  <td className="py-2.5 text-end tabular-nums" dir="ltr">
                    {line.price.toFixed(2)}
                  </td>
                  <td className="py-2.5 text-end tabular-nums font-medium" dir="ltr">
                    {(line.price * line.quantity).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Totals */}
          <div className="py-6 space-y-1.5 text-sm">
            <div className="flex justify-between text-muted-foreground">
              <span>{i.subtotal}</span>
              <span className="tabular-nums" dir="ltr">
                {(order.subtotal ?? order.total).toFixed(2)} JOD
              </span>
            </div>
            {(order.discount ?? 0) > 0 ? (
              <div className="flex justify-between text-primary">
                <span>{i.discount}</span>
                <span className="tabular-nums" dir="ltr">
                  -{order.discount?.toFixed(2)} JOD
                </span>
              </div>
            ) : null}
            {(order.shippingFee ?? 0) > 0 ? (
              <div className="flex justify-between text-muted-foreground">
                <span>{i.shipping}</span>
                <span className="tabular-nums" dir="ltr">
                  {order.shippingFee?.toFixed(2)} JOD
                </span>
              </div>
            ) : null}
            <div className="flex justify-between text-base font-bold pt-2 border-t border-border">
              <span>{i.total}</span>
              <span className="tabular-nums" dir="ltr">
                {order.total.toFixed(2)} JOD
              </span>
            </div>
            {(order.refundedAmount ?? 0) > 0 ? (
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>{i.refunded}</span>
                <span className="tabular-nums" dir="ltr">
                  {order.refundedAmount?.toFixed(2)} JOD
                </span>
              </div>
            ) : null}
            <div className="flex justify-between text-xs text-muted-foreground pt-1">
              <span>{i.payment}</span>
              <span>{order.paymentMethod === "card" ? i.card : i.cod}</span>
            </div>
          </div>

          {/* Footer */}
          <p className="text-center text-xs text-muted-foreground border-t border-border pt-6">
            {i.footer}
          </p>
        </div>
      </div>
    </main>
  )
}
