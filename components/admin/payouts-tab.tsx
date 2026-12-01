"use client"

import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import { Loader2, Wallet, Landmark } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/lib/i18n"
import { adminFetch, adminErrorText } from "@/components/admin/api"
import type { LedgerSummary } from "@/lib/ledger"

type VendorRow = {
  vendorId: string
  shopName: string
  email: string
  city: string
  commissionRate: number | null
  summary: LedgerSummary
}

type PayoutRow = {
  id: string
  vendorId?: string
  vendorName?: string
  amount: number
  note?: string
  status?: string
  createdAt?: { seconds: number; nanoseconds: number } | null
}

/** Pure data fetch (no setState) — usable from effects and event handlers alike. */
const fetchPayoutData = async (): Promise<{ vendors: VendorRow[]; payouts: PayoutRow[] }> => {
  const data = await adminFetch<{
    success?: boolean
    vendors?: VendorRow[]
    payouts?: PayoutRow[]
  }>("/api/admin/payouts")
  return { vendors: data.vendors ?? [], payouts: data.payouts ?? [] }
}

export function AdminPayoutsTab() {
  const { t } = useLanguage()
  const p = t.payouts
  const [vendors, setVendors] = useState<VendorRow[]>([])
  const [payouts, setPayouts] = useState<PayoutRow[]>([])
  const [loading, setLoading] = useState(true)
  const [payFor, setPayFor] = useState<string | null>(null)
  const [amount, setAmount] = useState("")
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const result = await fetchPayoutData()
      setVendors(result.vendors)
      setPayouts(result.payouts)
    } catch (error) {
      toast.error(adminErrorText(error, t.admin.errors))
    } finally {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const result = await fetchPayoutData()
        if (!cancelled) {
          setVendors(result.vendors)
          setPayouts(result.payouts)
        }
      } catch (error) {
        if (!cancelled) toast.error(adminErrorText(error, t.admin.errors))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const submitPayout = async (vendorId: string) => {
    const value = Number.parseFloat(amount)
    if (!Number.isFinite(value) || value <= 0) {
      toast.error(p.invalidAmount)
      return
    }
    setBusy(true)
    try {
      await adminFetch("/api/admin/payouts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vendorId, amount: value, note: note.trim() || undefined }),
      })
      toast.success(p.paidSuccess)
      setPayFor(null)
      setAmount("")
      setNote("")
      await load()
    } catch (error) {
      toast.error(adminErrorText(error, t.admin.errors))
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-16" role="status">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="bg-background rounded-2xl border border-border shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-border bg-muted/20 flex items-center gap-2">
          <Wallet className="size-5" />
          <h3 className="text-lg font-semibold">{p.vendorsTitle}</h3>
        </div>
        {vendors.length === 0 ? (
          <p className="p-10 text-center text-sm text-muted-foreground">{p.noVendors}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-start text-muted-foreground">
                  <th className="px-6 py-3 text-start font-medium">{p.vendor}</th>
                  <th className="px-4 py-3 text-start font-medium">{p.commission}</th>
                  <th className="px-4 py-3 text-start font-medium">{p.lifetimeGross}</th>
                  <th className="px-4 py-3 text-start font-medium">{p.balance}</th>
                  <th className="px-4 py-3 text-end font-medium">{p.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {vendors.map((vendor) => (
                  <tr key={vendor.vendorId} className="hover:bg-muted/10">
                    <td className="px-6 py-3">
                      <p className="font-medium">{vendor.shopName}</p>
                      <p className="text-xs text-muted-foreground">{vendor.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      {vendor.commissionRate !== null
                        ? `${(vendor.commissionRate * 100).toFixed(0)}%`
                        : p.defaultRate}
                    </td>
                    <td className="px-4 py-3">{vendor.summary.lifetimeGross.toFixed(2)} JOD</td>
                    <td className={`px-4 py-3 font-semibold ${vendor.summary.balance < 0 ? "text-red-600" : "text-green-600"}`}>
                      {vendor.summary.balance.toFixed(2)} JOD
                    </td>
                    <td className="px-4 py-3 text-end">
                      {payFor === vendor.vendorId ? (
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={amount}
                            onChange={(e) => setAmount(e.target.value)}
                            placeholder={p.amountLabel}
                            className="w-24 rounded-lg border border-border bg-background px-2 py-1 text-sm"
                            aria-label={p.amountLabel}
                          />
                          <input
                            type="text"
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            placeholder={p.noteLabel}
                            className="w-32 rounded-lg border border-border bg-background px-2 py-1 text-sm"
                            aria-label={p.noteLabel}
                          />
                          <Button size="sm" disabled={busy} onClick={() => submitPayout(vendor.vendorId)}>
                            {busy ? <Loader2 className="size-4 animate-spin" /> : null}
                            {p.confirm}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setPayFor(null)}>
                            {p.cancelBtn}
                          </Button>
                        </div>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={vendor.summary.balance <= 0}
                          onClick={() => {
                            setPayFor(vendor.vendorId)
                            setAmount(vendor.summary.balance > 0 ? vendor.summary.balance.toFixed(2) : "")
                            setNote("")
                          }}
                        >
                          <Landmark className="size-4" />
                          {p.markPaid}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="bg-background rounded-2xl border border-border shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-border bg-muted/20">
          <h3 className="text-lg font-semibold">{p.historyTitle}</h3>
        </div>
        {payouts.length === 0 ? (
          <p className="p-10 text-center text-sm text-muted-foreground">{p.noHistory}</p>
        ) : (
          <ul className="divide-y divide-border">
            {payouts.map((payout) => (
              <li key={payout.id} className="px-6 py-3 flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold">
                    {payout.vendorName ?? payout.vendorId} — {payout.amount.toFixed(2)} JOD
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {payout.createdAt
                      ? new Date(payout.createdAt.seconds * 1000).toLocaleString()
                      : ""}
                    {payout.note ? ` · ${payout.note}` : ""}
                  </p>
                </div>
                <span className="inline-flex items-center rounded-full bg-green-100 text-green-800 px-2.5 py-1 text-xs font-semibold">
                  {payout.status ?? p.paidBadge}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
