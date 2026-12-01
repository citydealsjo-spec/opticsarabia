"use client"

import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import { Loader2, Ticket, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/lib/i18n"
import { adminFetch, adminErrorText } from "@/components/admin/api"

type CouponRow = {
  id: string
  code: string
  type: "percent" | "fixed"
  value: number
  minSubtotal: number | null
  maxDiscount: number | null
  usageLimit: number | null
  usedCount: number
  active: boolean
  note: string
  expiresAtMs: number | null
  createdAtMs: number | null
}

/** Pure data fetch (no setState) — usable from effects and handlers alike. */
const fetchCoupons = async (): Promise<CouponRow[]> => {
  const data = await adminFetch<{ success?: boolean; coupons?: CouponRow[] }>("/api/admin/coupons")
  return data.coupons ?? []
}

export function AdminCouponsTab() {
  const { t } = useLanguage()
  const c = t.coupons
  const [coupons, setCoupons] = useState<CouponRow[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    code: "",
    type: "percent" as "percent" | "fixed",
    value: "",
    minSubtotal: "",
    maxDiscount: "",
    expiresAt: "",
    usageLimit: "",
    note: "",
  })

  const load = useCallback(async () => {
    try {
      const rows = await fetchCoupons()
      setCoupons(rows)
    } catch (error) {
      toast.error(adminErrorText(error, t.admin.errors))
    } finally {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.loadFailed])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const rows = await fetchCoupons()
        if (!cancelled) setCoupons(rows)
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
  }, [c.loadFailed])

  const createCoupon = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    const value = Number.parseFloat(form.value)
    if (!form.code.trim() || !Number.isFinite(value) || value <= 0) {
      toast.error(c.invalidInput)
      return
    }
    setBusy(true)
    try {
      await adminFetch("/api/admin/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: form.code.trim().toUpperCase(),
          type: form.type,
          value,
          minSubtotal: form.minSubtotal ? Number.parseFloat(form.minSubtotal) : undefined,
          maxDiscount: form.maxDiscount ? Number.parseFloat(form.maxDiscount) : undefined,
          expiresAt: form.expiresAt || undefined,
          usageLimit: form.usageLimit ? Number.parseInt(form.usageLimit, 10) : undefined,
          note: form.note.trim() || undefined,
        }),
      })
      toast.success(c.created)
      setForm({ code: "", type: "percent", value: "", minSubtotal: "", maxDiscount: "", expiresAt: "", usageLimit: "", note: "" })
      await load()
    } catch (error) {
      toast.error(adminErrorText(error, t.admin.errors))
    } finally {
      setBusy(false)
    }
  }

  const toggleCoupon = async (row: CouponRow) => {
    try {
      await adminFetch("/api/admin/coupons", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: row.code, active: !row.active }),
      })
      toast.success(c.toggled)
      setCoupons(coupons.map((r) => (r.id === row.id ? { ...r, active: !r.active } : r)))
    } catch (error) {
      toast.error(adminErrorText(error, t.admin.errors))
    }
  }

  const deleteCoupon = async (row: CouponRow) => {
    try {
      await adminFetch(`/api/admin/coupons?code=${encodeURIComponent(row.code)}`, {
        method: "DELETE",
      })
      toast.success(c.deleted)
      setCoupons(coupons.filter((r) => r.id !== row.id))
    } catch (error) {
      toast.error(adminErrorText(error, t.admin.errors))
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-16" role="status">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  const inputCls =
    "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"

  return (
    <div className="space-y-6">
      {/* Create form */}
      <form
        onSubmit={createCoupon}
        className="bg-background rounded-2xl border border-border shadow-sm p-6 space-y-4"
      >
        <h3 className="text-lg font-semibold flex items-center gap-2">
          <Plus className="size-5 text-primary" />
          {c.newTitle}
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <label className="block">
            <span className="text-xs text-muted-foreground block mb-1">{c.code}</span>
            <input
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              className={inputCls}
              required
              minLength={2}
              maxLength={40}
              dir="ltr"
            />
          </label>
          <label className="block">
            <span className="text-xs text-muted-foreground block mb-1">{c.type}</span>
            <select
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value as "percent" | "fixed" })}
              className={inputCls}
            >
              <option value="percent">{c.percent}</option>
              <option value="fixed">{c.fixed}</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-muted-foreground block mb-1">{c.value}</span>
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={form.value}
              onChange={(e) => setForm({ ...form, value: e.target.value })}
              className={inputCls}
              required
            />
          </label>
          <label className="block">
            <span className="text-xs text-muted-foreground block mb-1">{c.minSubtotalField}</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.minSubtotal}
              onChange={(e) => setForm({ ...form, minSubtotal: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="block">
            <span className="text-xs text-muted-foreground block mb-1">{c.maxDiscount}</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.maxDiscount}
              onChange={(e) => setForm({ ...form, maxDiscount: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="block">
            <span className="text-xs text-muted-foreground block mb-1">{c.expiresAt}</span>
            <input
              type="date"
              value={form.expiresAt}
              onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="block">
            <span className="text-xs text-muted-foreground block mb-1">{c.usageLimitField}</span>
            <input
              type="number"
              min="1"
              step="1"
              value={form.usageLimit}
              onChange={(e) => setForm({ ...form, usageLimit: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="block">
            <span className="text-xs text-muted-foreground block mb-1">{c.note}</span>
            <input
              type="text"
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              className={inputCls}
              maxLength={300}
            />
          </label>
        </div>
        <Button type="submit" disabled={busy}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : null}
          {c.create}
        </Button>
      </form>

      {/* List */}
      <div className="bg-background rounded-2xl border border-border shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-border bg-muted/20 flex items-center gap-2">
          <Ticket className="size-5" />
          <h3 className="text-lg font-semibold">{c.adminTitle}</h3>
        </div>
        {coupons.length === 0 ? (
          <p className="p-10 text-center text-sm text-muted-foreground">{c.adminEmpty}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-start text-muted-foreground">
                  <th className="px-6 py-3 text-start font-medium">{c.code}</th>
                  <th className="px-4 py-3 text-start font-medium">{c.type}</th>
                  <th className="px-4 py-3 text-start font-medium">{c.value}</th>
                  <th className="px-4 py-3 text-start font-medium">{c.usageLimit}</th>
                  <th className="px-4 py-3 text-start font-medium">{c.active}</th>
                  <th className="px-4 py-3 text-end font-medium" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {coupons.map((row) => (
                  <tr key={row.id} className="hover:bg-muted/10">
                    <td className="px-6 py-3 font-mono font-medium" dir="ltr">
                      {row.code}
                    </td>
                    <td className="px-4 py-3">{row.type === "percent" ? c.percent : c.fixed}</td>
                    <td className="px-4 py-3">
                      {row.type === "percent" ? `${row.value}%` : `${row.value.toFixed(2)} JOD`}
                      {row.minSubtotal ? (
                        <span className="block text-xs text-muted-foreground">
                          ≥ {row.minSubtotal.toFixed(2)} JOD
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      {row.usageLimit ? `${row.usedCount}/${row.usageLimit}` : `${row.usedCount}`}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleCoupon(row)}
                        className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${
                          row.active
                            ? "bg-green-100 text-green-800"
                            : "bg-gray-200 text-gray-700"
                        }`}
                      >
                        {row.active ? c.active : c.inactive}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-end">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        onClick={() => deleteCoupon(row)}
                        aria-label={`${c.deleted}: ${row.code}`}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
