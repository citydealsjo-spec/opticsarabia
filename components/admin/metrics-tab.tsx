"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { BarChart3, DollarSign, Package, RotateCcw, ShoppingBag, TrendingUp } from "lucide-react"
import { useLanguage } from "@/lib/i18n"
import { adminFetch, adminErrorText } from "@/components/admin/api"
import type { OrderMetrics, StatusCount, DaySeriesPoint, TopProduct, TopVendor } from "@/lib/metrics"

type MetricsResponse = {
  success?: boolean
  windowDays?: number
  commissionRate?: number
  metrics?: OrderMetrics
  series?: DaySeriesPoint[]
  topProducts?: TopProduct[]
  topVendors?: Array<TopVendor & { shopName?: string }>
  error?: string
}

/** Pure data fetch (no setState) — usable from effects and handlers alike. */
const fetchMetrics = async (): Promise<MetricsResponse> =>
  adminFetch<MetricsResponse>("/api/admin/metrics")

function KpiCard({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode
  label: string
  value: string
  hint?: string
}) {
  return (
    <div className="rounded-xl border border-border bg-background p-4 sm:p-5">
      <div className="flex items-center gap-2 text-muted-foreground">
        <span className="rounded-full bg-primary/10 p-1.5 text-primary">{icon}</span>
        <span className="text-xs font-medium sm:text-sm">{label}</span>
      </div>
      <p className="mt-3 text-xl font-bold tabular-nums sm:text-2xl" dir="ltr">
        {value}
      </p>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

export function AdminMetricsTab() {
  const { t, lang } = useLanguage()
  const s = t.metrics
  const [data, setData] = useState<MetricsResponse | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const result = await fetchMetrics()
        if (!cancelled) setData(result)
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

  if (loading) {
    return (
      <div
        className="p-12 text-center text-muted-foreground flex flex-col items-center"
        role="status"
      >
        <BarChart3 className="size-8 animate-pulse mb-3 opacity-50" />
        <p>{s.title}…</p>
      </div>
    )
  }

  const metrics = data?.metrics
  const series = data?.series ?? []
  const products = data?.topProducts ?? []
  const vendors = data?.topVendors ?? []

  if (!metrics || (metrics.orderCount === 0 && metrics.byStatus.length === 0)) {
    return (
      <div className="p-12 text-center text-muted-foreground flex flex-col items-center">
        <BarChart3 className="size-12 mx-auto text-muted-foreground/30 mb-3" />
        <p>{s.empty}</p>
      </div>
    )
  }

  const maxGmv = Math.max(1, ...series.map((p) => p.gmv))
  const commissionPct = data?.commissionRate
    ? `${Math.round(data.commissionRate * 1000) / 10}%`
    : "10%"

  return (
    <div className="space-y-6">
      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        <KpiCard
          icon={<TrendingUp className="size-4" />}
          label={s.gmv}
          value={`${metrics.gmv.toFixed(2)} JOD`}
          hint={`${s.netSales}: ${metrics.netSales.toFixed(2)} JOD`}
        />
        <KpiCard
          icon={<ShoppingBag className="size-4" />}
          label={s.orders}
          value={String(metrics.orderCount)}
          hint={`${data?.windowDays ?? 90}d`}
        />
        <KpiCard
          icon={<DollarSign className="size-4" />}
          label={s.aov}
          value={`${metrics.avgOrderValue.toFixed(2)} JOD`}
        />
        <KpiCard
          icon={<Package className="size-4" />}
          label={s.commission}
          value={`${metrics.commission.toFixed(2)} JOD`}
          hint={`@ ${commissionPct}`}
        />
        <KpiCard
          icon={<RotateCcw className="size-4" />}
          label={s.refunds}
          value={`${metrics.refunds.toFixed(2)} JOD`}
        />
      </div>

      {/* Status breakdown */}
      <div className="rounded-xl border border-border bg-background p-4 sm:p-5">
        <h3 className="text-sm font-semibold mb-3">{s.byStatus}</h3>
        <div className="flex flex-wrap gap-2">
          {metrics.byStatus.map((entry: StatusCount) => (
            <span
              key={entry.status}
              className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-medium"
            >
              {t.tracking.statuses[entry.status as keyof typeof t.tracking.statuses] ??
                entry.status}
              <span className="rounded-full bg-primary/10 px-1.5 text-primary tabular-nums">
                {entry.count}
              </span>
            </span>
          ))}
        </div>
      </div>

      {/* Daily sales chart (pure CSS bars) */}
      <div className="rounded-xl border border-border bg-background p-4 sm:p-5">
        <h3 className="text-sm font-semibold mb-4">{s.last14}</h3>
        <div className="flex h-36 items-end gap-1 sm:gap-1.5" dir="ltr">
          {series.map((point) => {
            const height = Math.max(2, Math.round((point.gmv / maxGmv) * 100))
            const day = Number(point.date.slice(8, 10))
            return (
              <div key={point.date} className="group relative flex flex-1 flex-col items-center gap-1">
                <span className="pointer-events-none absolute -top-5 z-10 hidden rounded bg-foreground px-1.5 py-0.5 text-[10px] text-background group-hover:block">
                  {point.gmv.toFixed(0)} JOD · {point.orders}
                </span>
                <div
                  className="w-full rounded-t bg-primary/80 group-hover:bg-primary"
                  style={{ height: `${height}%` }}
                  aria-hidden
                />
                <span className="text-[9px] tabular-nums text-muted-foreground">{day}</span>
              </div>
            )
          })}
        </div>
      </div>

      {/* Top products + vendors */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-background p-4 sm:p-5">
          <h3 className="text-sm font-semibold mb-3">{s.topProducts}</h3>
          {products.length === 0 ? (
            <p className="text-sm text-muted-foreground">{s.empty}</p>
          ) : (
            <ol className="space-y-2">
              {products.map((product: TopProduct, index) => (
                <li
                  key={product.id}
                  className="flex items-center gap-3 rounded-lg bg-muted/40 px-3 py-2 text-sm"
                >
                  <span className="size-6 shrink-0 rounded-full bg-primary/10 text-center text-xs font-bold leading-6 text-primary">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium">{product.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {s.units.replace("{n}", String(product.units))}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums" dir="ltr">
                    {product.revenue.toFixed(2)} JOD
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="rounded-xl border border-border bg-background p-4 sm:p-5">
          <h3 className="text-sm font-semibold mb-3">{s.topVendors}</h3>
          {vendors.length === 0 ? (
            <p className="text-sm text-muted-foreground">{s.empty}</p>
          ) : (
            <ol className="space-y-2">
              {vendors.map((vendor: TopVendor & { shopName?: string }, index) => (
                <li
                  key={vendor.shopId}
                  className="flex items-center gap-3 rounded-lg bg-muted/40 px-3 py-2 text-sm"
                >
                  <span className="size-6 shrink-0 rounded-full bg-primary/10 text-center text-xs font-bold leading-6 text-primary">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium">{vendor.shopName}</span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {s.orderCount.replace("{n}", String(vendor.orders))}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums" dir="ltr">
                    {vendor.gmv.toFixed(2)} JOD
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        {s.subtitle} · {lang === "ar" ? "العمولة محسوبة على قيمة البضائع فقط" : "Commission estimated on goods value only"}
      </p>
    </div>
  )
}
