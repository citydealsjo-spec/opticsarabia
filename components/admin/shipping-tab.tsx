"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Loader2, Truck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/lib/i18n"
import { adminFetch, adminErrorText } from "@/components/admin/api"
import type { Governorate } from "@/lib/shipping"

type ZoneRow = {
  governorate: Governorate
  fee: number
  freeAbove: number | null
  overridden: boolean
  updatedAtMs: number | null
}

/** Pure data fetch (no setState) — usable from effects and handlers alike. */
const fetchZones = async (): Promise<ZoneRow[]> => {
  const data = await adminFetch<{ success?: boolean; zones?: ZoneRow[] }>("/api/admin/shipping-zones")
  return data.zones ?? []
}

export function AdminShippingTab() {
  const { t } = useLanguage()
  const s = t.shipping
  const [zones, setZones] = useState<ZoneRow[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<Record<string, { fee: string; freeAbove: string }>>({})

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const rows = await fetchZones()
        if (!cancelled) {
          setZones(rows)
          setDrafts(
            Object.fromEntries(
              rows.map((z) => [
                z.governorate,
                { fee: z.fee.toFixed(2), freeAbove: z.freeAbove ? z.freeAbove.toFixed(2) : "" },
              ]),
            ),
          )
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
  }, [s.loadFailed])

  const saveZone = async (gov: Governorate) => {
    if (busy) return
    const draft = drafts[gov]
    const fee = Number.parseFloat(draft?.fee ?? "")
    const freeAboveRaw = draft?.freeAbove?.trim()
    const freeAbove = freeAboveRaw ? Number.parseFloat(freeAboveRaw) : null
    if (!Number.isFinite(fee) || fee < 0 || fee > 50) {
      toast.error(s.invalidFee)
      return
    }
    setBusy(gov)
    try {
      await adminFetch("/api/admin/shipping-zones", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ governorate: gov, fee, freeAbove }),
      })
      toast.success(s.saved)
      setZones(
        zones.map((z) =>
          z.governorate === gov
            ? { ...z, fee, freeAbove: freeAbove && freeAbove > 0 ? freeAbove : null, overridden: true }
            : z,
        ),
      )
    } catch (error) {
      toast.error(adminErrorText(error, t.admin.errors))
    } finally {
      setBusy(null)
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
    "w-28 rounded-lg border border-border bg-background px-2 py-1.5 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"

  return (
    <div className="bg-background rounded-2xl border border-border shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-border bg-muted/20 flex items-center gap-2">
        <Truck className="size-5" />
        <h3 className="text-lg font-semibold">{s.zonesTitle}</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-start text-muted-foreground">
              <th className="px-6 py-3 text-start font-medium">{s.governorateLabel}</th>
              <th className="px-4 py-3 text-start font-medium">{s.feeLabel}</th>
              <th className="px-4 py-3 text-start font-medium">{s.freeAboveField}</th>
              <th className="px-4 py-3 text-end font-medium" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {zones.map((zone) => (
              <tr key={zone.governorate} className="hover:bg-muted/10">
                <td className="px-6 py-3 font-medium">
                  {s.governorates[zone.governorate]}
                  {zone.overridden ? (
                    <span className="ms-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">
                      {s.customBadge}
                    </span>
                  ) : null}
                </td>
                <td className="px-4 py-3">
                  <input
                    type="number"
                    min="0"
                    max="50"
                    step="0.25"
                    value={drafts[zone.governorate]?.fee ?? ""}
                    onChange={(e) =>
                      setDrafts({
                        ...drafts,
                        [zone.governorate]: { ...drafts[zone.governorate], fee: e.target.value },
                      })
                    }
                    className={inputCls}
                    aria-label={s.feeFor.replace("{gov}", s.governorates[zone.governorate])}
                  />
                </td>
                <td className="px-4 py-3">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={drafts[zone.governorate]?.freeAbove ?? ""}
                    onChange={(e) =>
                      setDrafts({
                        ...drafts,
                        [zone.governorate]: { ...drafts[zone.governorate], freeAbove: e.target.value },
                      })
                    }
                    className={inputCls}
                    placeholder="—"
                  />
                </td>
                <td className="px-4 py-3 text-end">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy === zone.governorate}
                    onClick={() => void saveZone(zone.governorate)}
                  >
                    {busy === zone.governorate ? <Loader2 className="size-4 animate-spin" /> : null}
                    {s.save}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
