"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { collection, query, where, orderBy, getDocs, limit } from "firebase/firestore"
import { db, auth } from "@/lib/firebase"
import { Loader2, Wallet, TrendingUp, Percent, Landmark } from "lucide-react"
import { useLanguage } from "@/lib/i18n"
import { summarizeLedger, type LedgerEntry, type LedgerEntryKind, type LedgerSummary } from "@/lib/ledger"

type Payout = {
  id: string
  amount: number
  note?: string
  status: string
  createdAt?: { seconds: number; nanoseconds: number } | null
}

const KIND_LABELS: Record<LedgerEntryKind, { ar: string; en: string }> = {
  sale_card: { ar: "بيع مدفوع بالبطاقة", en: "Card sale" },
  sale_cod_commission: { ar: "عمولة بيع (دفع عند الاستلام)", en: "COD commission" },
  refund_card: { ar: "استرداد بطاقة", en: "Card refund" },
  refund_cod_commission: { ar: "عكس عمولة استرداد", en: "COD refund reversal" },
  payout: { ar: "دفعة مستلمة", en: "Payout" },
  adjustment: { ar: "تسوية", en: "Adjustment" },
}

type LedgerEntryWithId = LedgerEntry & { id?: string }

export function VendorEarningsTab() {
  const { t, lang } = useLanguage()
  const e = t.earnings
  const [entries, setEntries] = useState<LedgerEntryWithId[]>([])
  const [payouts, setPayouts] = useState<Payout[]>([])
  const [summary, setSummary] = useState<LedgerSummary | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const user = auth.currentUser
    if (!user) return
    let cancelled = false
    ;(async () => {
      try {
        const [entriesSnap, payoutsSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, "ledger_entries"),
              where("vendorId", "==", user.uid),
              orderBy("createdAt", "desc"),
              limit(200),
            ),
          ),
          getDocs(
            query(
              collection(db, "payouts"),
              where("vendorId", "==", user.uid),
              orderBy("createdAt", "desc"),
              limit(50),
            ),
          ),
        ])
        if (cancelled) return
        const loaded = entriesSnap.docs.map((d) => ({ id: d.id, ...(d.data() as LedgerEntry) })) as LedgerEntryWithId[]
        setEntries(loaded)
        setPayouts(payoutsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Payout, "id">) })))
        setSummary(summarizeLedger(loaded))
      } catch (error) {
        console.error("Failed to load earnings", error)
        toast.error(e.loadFailed)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [e.loadFailed])

  if (loading) {
    return (
      <div className="flex justify-center py-16" role="status">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Summary cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="bg-background rounded-2xl border border-border p-5">
          <p className="text-sm text-muted-foreground flex items-center gap-2">
            <Wallet className="size-4 text-primary" />
            {e.balance}
          </p>
          <p className={`text-2xl font-bold mt-2 ${(summary?.balance ?? 0) < 0 ? "text-red-600" : ""}`}>
            {(summary?.balance ?? 0).toFixed(2)} JOD
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            {(summary?.balance ?? 0) >= 0 ? e.platformOwes : e.youOwePlatform}
          </p>
        </div>
        <div className="bg-background rounded-2xl border border-border p-5">
          <p className="text-sm text-muted-foreground flex items-center gap-2">
            <TrendingUp className="size-4 text-primary" />
            {e.lifetimeGross}
          </p>
          <p className="text-2xl font-bold mt-2">{(summary?.lifetimeGross ?? 0).toFixed(2)} JOD</p>
        </div>
        <div className="bg-background rounded-2xl border border-border p-5">
          <p className="text-sm text-muted-foreground flex items-center gap-2">
            <Percent className="size-4 text-primary" />
            {e.lifetimeCommission}
          </p>
          <p className="text-2xl font-bold mt-2">{(summary?.lifetimeCommission ?? 0).toFixed(2)} JOD</p>
        </div>
        <div className="bg-background rounded-2xl border border-border p-5">
          <p className="text-sm text-muted-foreground flex items-center gap-2">
            <Landmark className="size-4 text-primary" />
            {e.payoutsTotal}
          </p>
          <p className="text-2xl font-bold mt-2">{(summary?.payoutsTotal ?? 0).toFixed(2)} JOD</p>
        </div>
      </div>

      {/* Ledger entries */}
      <div className="bg-background rounded-2xl border border-border shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-border bg-muted/20">
          <h3 className="text-lg font-semibold">{e.entriesTitle}</h3>
        </div>
        {entries.length === 0 ? (
          <p className="p-10 text-center text-sm text-muted-foreground">{e.noEntries}</p>
        ) : (
          <ul className="divide-y divide-border max-h-96 overflow-y-auto">
            {entries.map((entry, index) => (
              <li key={entry.id ?? entry.orderId ?? `ledger-${index}`} className="px-6 py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">
                    {KIND_LABELS[entry.kind]?.[lang] ?? entry.kind}
                    {entry.orderId ? ` · #${entry.orderId.slice(0, 10)}…` : ""}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {entry.createdAt
                      ? new Date((entry.createdAt as { seconds: number }).seconds * 1000).toLocaleDateString()
                      : ""}
                    {entry.gross ? ` · ${e.grossLabel} ${entry.gross.toFixed(2)} JOD` : ""}
                  </p>
                </div>
                <p className={`font-semibold whitespace-nowrap ${(entry.amount ?? 0) < 0 ? "text-red-600" : "text-green-600"}`}>
                  {(entry.amount ?? 0) > 0 ? "+" : ""}
                  {(entry.amount ?? 0).toFixed(2)} JOD
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Payouts */}
      <div className="bg-background rounded-2xl border border-border shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-border bg-muted/20">
          <h3 className="text-lg font-semibold">{e.payoutsTitle}</h3>
        </div>
        {payouts.length === 0 ? (
          <p className="p-10 text-center text-sm text-muted-foreground">{e.noPayouts}</p>
        ) : (
          <ul className="divide-y divide-border">
            {payouts.map((payout) => (
              <li key={payout.id} className="px-6 py-3 flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold">{payout.amount.toFixed(2)} JOD</p>
                  <p className="text-xs text-muted-foreground">
                    {payout.createdAt
                      ? new Date(payout.createdAt.seconds * 1000).toLocaleDateString()
                      : ""}
                    {payout.note ? ` · ${payout.note}` : ""}
                  </p>
                </div>
                <span className="inline-flex items-center rounded-full bg-green-100 text-green-800 px-2.5 py-1 text-xs font-semibold">
                  {payout.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
