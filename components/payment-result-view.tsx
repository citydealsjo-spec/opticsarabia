"use client"

import { useEffect, useRef } from "react"
import Link from "next/link"
import { CheckCircle2, Clock, XCircle, ShoppingBag } from "lucide-react"
import { Button } from "@/components/ui/button"
import { SiteHeader } from "@/components/site-header"
import { useLanguage } from "@/lib/i18n"
import { trackPurchase } from "@/lib/analytics"

export type PaymentOutcome = "paid" | "pending" | "failed" | "unknown"

export function PaymentResultView({
  outcome,
  cartGroupId,
  total,
  orderCount,
  paidAtMs,
}: {
  outcome: PaymentOutcome
  cartGroupId: string
  total?: number
  orderCount?: number
  paidAtMs?: number
}) {
  const { t } = useLanguage()
  const p = t.paymentResult

  // Purchase event: fire exactly once per cart, only when money was captured.
  const purchasedRef = useRef(false)
  useEffect(() => {
    if (outcome !== "paid" || !cartGroupId || purchasedRef.current) return
    const key = `nazarat_purchase_${cartGroupId}`
    try {
      if (sessionStorage.getItem(key)) return
      sessionStorage.setItem(key, "1")
    } catch {
      /* private mode — best effort dedupe only */
    }
    purchasedRef.current = true
    trackPurchase(cartGroupId, total ?? 0, [{ id: cartGroupId, name: "Order", price: total ?? 0 }])
  })

  const icons = {
    paid: <CheckCircle2 className="size-16 text-green-500" />,
    pending: <Clock className="size-16 text-amber-500" />,
    failed: <XCircle className="size-16 text-red-500" />,
    unknown: <ShoppingBag className="size-16 text-muted-foreground" />,
  } as const

  const titles = {
    paid: p.paidTitle,
    pending: p.pendingTitle,
    failed: p.failedTitle,
    unknown: p.unknownTitle,
  } as const

  const descs = {
    paid: p.paidDesc,
    pending: p.pendingDesc,
    failed: p.failedDesc,
    unknown: p.unknownDesc,
  } as const

  return (
    <main className="min-h-screen bg-muted/30">
      <SiteHeader />
      <div className="max-w-lg mx-auto px-4 py-20">
        <div className="bg-background rounded-2xl border border-border shadow-sm p-10 text-center">
          <div className="flex justify-center mb-5" aria-hidden>
            {icons[outcome]}
          </div>
          <h1 className="text-2xl font-bold mb-3">{titles[outcome]}</h1>
          <p className="text-muted-foreground mb-6">{descs[outcome]}</p>

          {cartGroupId && (
            <p className="font-mono text-xs text-muted-foreground bg-muted/50 rounded-lg py-2 px-3 mb-6" dir="ltr">
              {cartGroupId}
            </p>
          )}

          {typeof total === "number" && total > 0 && (
            <p className="text-lg font-semibold mb-1">
              {total.toFixed(2)} JOD
              {orderCount && orderCount > 1 ? (
                <span className="text-sm font-normal text-muted-foreground">
                  {" "}
                  · {orderCount} {p.ordersLabel}
                </span>
              ) : null}
            </p>
          )}
          {paidAtMs && (
            <p className="text-sm text-muted-foreground mb-6">{new Date(paidAtMs).toLocaleString()}</p>
          )}

          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            {outcome === "paid" || outcome === "pending" ? (
              <Link href="/account">
                <Button className="w-full sm:w-auto">{p.viewOrders}</Button>
              </Link>
            ) : null}
            <Link href="/search">
              <Button variant="outline" className="w-full sm:w-auto">
                {p.continueShopping}
              </Button>
            </Link>
          </div>
        </div>
      </div>
    </main>
  )
}
