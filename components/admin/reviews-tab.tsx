"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Loader2, Star, MessageSquareText } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/lib/i18n"
import { adminFetch, adminErrorText } from "@/components/admin/api"

type ReviewRow = {
  id: string
  productId: string
  buyerName: string
  rating: number
  comment: string
  status: "published" | "hidden"
  createdAtMs: number | null
}

/** Pure data fetch (no setState) — usable from effects and handlers alike. */
const fetchReviews = async (): Promise<ReviewRow[]> => {
  const data = await adminFetch<{ success?: boolean; reviews?: ReviewRow[] }>("/api/admin/reviews")
  return data.reviews ?? []
}

export function AdminReviewsTab() {
  const { t, lang } = useLanguage()
  const r = t.reviews
  const [reviews, setReviews] = useState<ReviewRow[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const rows = await fetchReviews()
        if (!cancelled) setReviews(rows)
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
  }, [r.loadFailedAdmin])

  const setStatus = async (row: ReviewRow, status: "published" | "hidden") => {
    if (busyId) return
    setBusyId(row.id)
    try {
      await adminFetch("/api/admin/reviews", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: row.id, status }),
      })
      toast.success(r.updated)
      setReviews(reviews.map((x) => (x.id === row.id ? { ...x, status } : x)))
    } catch (error) {
      toast.error(adminErrorText(error, t.admin.errors))
    } finally {
      setBusyId(null)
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
    <div className="bg-background rounded-2xl border border-border shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-border bg-muted/20 flex items-center gap-2">
        <MessageSquareText className="size-5" />
        <h3 className="text-lg font-semibold">{r.adminTitle}</h3>
      </div>
      {reviews.length === 0 ? (
        <p className="p-10 text-center text-sm text-muted-foreground">{r.adminEmpty}</p>
      ) : (
        <ul className="divide-y divide-border">
          {reviews.map((row) => (
            <li key={row.id} className="p-6 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="inline-flex items-center gap-1">
                    <Star className="size-4 fill-amber-400 text-amber-400" />
                    <span className="font-semibold">{row.rating}</span>
                  </span>
                  <span className="font-medium text-sm truncate">{row.buyerName}</span>
                  <Link
                    href={`/product/${row.productId}`}
                    className="text-xs text-muted-foreground hover:text-primary truncate"
                  >
                    {row.productId}
                  </Link>
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      row.status === "published"
                        ? "bg-green-100 text-green-800"
                        : "bg-gray-200 text-gray-700"
                    }`}
                  >
                    {row.status === "published" ? (t.reviews.publish as string) : (t.reviews.hidden as string)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {row.status === "published" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === row.id}
                      onClick={() => void setStatus(row, "hidden")}
                    >
                      {r.hide}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === row.id}
                      onClick={() => void setStatus(row, "published")}
                    >
                      {r.publish}
                    </Button>
                  )}
                </div>
              </div>
              <p className="text-sm text-foreground/90 whitespace-pre-line">{row.comment}</p>
              {row.createdAtMs ? (
                <p className="text-xs text-muted-foreground">
                  {new Date(row.createdAtMs).toLocaleString(lang === "ar" ? "ar-JO" : "en-GB")}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
