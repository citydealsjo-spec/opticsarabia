"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { collection, query, orderBy, getDocs, limit } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { Loader2, RotateCcw, CheckCircle2, XCircle, Banknote } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/lib/i18n"
import { adminFetch, adminErrorText } from "@/components/admin/api"
import { RETURN_STATUS_LABELS, RETURN_TYPE_LABELS, type ReturnStatus, type ReturnType } from "@/lib/returns"

type ReturnRequest = {
  id: string
  orderId: string
  customerId: string
  customerName?: string
  shopId: string
  items?: Array<{ id: string; name: string; price: number; quantity: number }>
  refundAmount?: number
  type: ReturnType
  reason: string
  status: ReturnStatus
  refundMethod?: string
  createdAt?: { seconds: number; nanoseconds: number } | null
}

/** Admin oversight of all return requests (same actions as the vendor queue). */
export function AdminReturnsTab() {
  const { t, lang } = useLanguage()
  const r = t.returns
  const [requests, setRequests] = useState<ReturnRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const snap = await getDocs(
          query(collection(db, "return_requests"), orderBy("createdAt", "desc"), limit(100)),
        )
        if (!cancelled) {
          setRequests(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReturnRequest, "id">) })))
        }
      } catch (error) {
        console.error("Failed to load returns", error)
        toast.error(r.loadFailed)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [r.loadFailed])

  const act = async (request: ReturnRequest, action: "approve" | "reject" | "refund") => {
    if (busyId) return
    setBusyId(request.id)
    try {
      await adminFetch(`/api/returns/${request.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      })
      toast.success(r.actionDone)
      setRequests((list) =>
        list.map((item) =>
          item.id === request.id
            ? {
                ...item,
                status:
                  action === "approve" ? "approved" : action === "reject" ? "rejected" : "refunded",
              }
            : item,
        ),
      )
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

  if (requests.length === 0) {
    return (
      <div className="bg-background rounded-2xl border border-border p-12 text-center">
        <RotateCcw className="size-12 mx-auto text-muted-foreground/30 mb-3" />
        <p className="text-muted-foreground">{r.queueEmpty}</p>
      </div>
    )
  }

  return (
    <ul className="space-y-4">
      {requests.map((request) => {
        const labels = RETURN_STATUS_LABELS[request.status]
        const type = RETURN_TYPE_LABELS[request.type]
        return (
          <li key={request.id} className="bg-background rounded-2xl border border-border p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div>
                <p className="font-semibold">
                  {type[lang]} · #{request.orderId.slice(0, 12)}…
                </p>
                <p className="text-xs text-muted-foreground">
                  {r.shopLabel}: {request.shopId.slice(0, 10)}… ·{" "}
                  {request.customerName ?? request.customerId.slice(0, 8)}
                </p>
              </div>
              <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(request.status)}`}>
                {labels[lang]}
              </span>
            </div>

            <p className="text-sm bg-muted/40 rounded-lg p-3 mb-3">“{request.reason}”</p>

            {typeof request.refundAmount === "number" && (
              <p className="text-sm font-semibold mb-3">
                {r.refundAmount}: {request.refundAmount.toFixed(2)} JOD
                {request.refundMethod ? ` (${request.refundMethod})` : ""}
              </p>
            )}

            {(request.status === "requested" || request.status === "approved") && (
              <div className="flex flex-wrap gap-2">
                {request.status === "requested" && (
                  <>
                    <Button size="sm" disabled={busyId === request.id} onClick={() => act(request, "approve")}>
                      {busyId === request.id ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
                      {r.approve}
                    </Button>
                    <Button size="sm" variant="destructive" disabled={busyId === request.id} onClick={() => act(request, "reject")}>
                      <XCircle className="size-4" />
                      {r.reject}
                    </Button>
                  </>
                )}
                <Button size="sm" variant="outline" disabled={busyId === request.id} onClick={() => act(request, "refund")}>
                  <Banknote className="size-4" />
                  {r.markRefunded}
                </Button>
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function statusClass(status: ReturnStatus): string {
  switch (status) {
    case "approved":
      return "bg-blue-100 text-blue-800"
    case "refunded":
      return "bg-green-100 text-green-800"
    case "rejected":
      return "bg-red-100 text-red-800"
    case "cancelled":
      return "bg-gray-100 text-gray-600"
    default:
      return "bg-yellow-100 text-yellow-800"
  }
}
