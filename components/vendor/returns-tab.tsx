"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { collection, query, where, orderBy, getDocs } from "firebase/firestore"
import { db, auth } from "@/lib/firebase"
import { Loader2, RotateCcw, CheckCircle2, XCircle, Banknote } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/lib/i18n"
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
  resolutionNote?: string
  createdAt?: { seconds: number; nanoseconds: number } | null
}

export function VendorReturnsTab() {
  const { t, lang } = useLanguage()
  const r = t.returns
  const [requests, setRequests] = useState<ReturnRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    const user = auth.currentUser
    if (!user) return
    let cancelled = false
    ;(async () => {
      try {
        const q = query(
          collection(db, "return_requests"),
          where("shopId", "==", user.uid),
          orderBy("createdAt", "desc"),
        )
        const snap = await getDocs(q)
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
    const user = auth.currentUser
    if (!user) return
    setBusyId(request.id)
    try {
      const token = await user.getIdToken()
      const res = await fetch(`/api/returns/${request.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action }),
      })
      const data = (await res.json()) as { success?: boolean; error?: string }
      if (!res.ok || !data.success) throw new Error(data.error ?? "Action failed")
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
      toast.error(error instanceof Error ? error.message : r.actionFailed)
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
                  {request.customerName ?? request.customerId.slice(0, 8)}
                  {request.createdAt
                    ? ` · ${new Date(request.createdAt.seconds * 1000).toLocaleDateString()}`
                    : ""}
                </p>
              </div>
              <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(request.status)}`}>
                {labels[lang]}
              </span>
            </div>

            <p className="text-sm bg-muted/40 rounded-lg p-3 mb-2">“{request.reason}”</p>

            {request.items && request.items.length > 0 && (
              <ul className="text-sm text-muted-foreground space-y-1 mb-3">
                {request.items.map((item, i) => (
                  <li key={i} className="flex justify-between">
                    <span>
                      {item.quantity}× {item.name}
                    </span>
                    <span>{(item.price * item.quantity).toFixed(2)} JOD</span>
                  </li>
                ))}
              </ul>
            )}

            {typeof request.refundAmount === "number" && (
              <p className="text-sm font-semibold mb-3">
                {r.refundAmount}: {request.refundAmount.toFixed(2)} JOD
                {request.refundMethod ? ` (${request.refundMethod})` : ""}
              </p>
            )}

            {request.status === "requested" && (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={busyId === request.id} onClick={() => act(request, "approve")}>
                  {busyId === request.id ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
                  {r.approve}
                </Button>
                <Button size="sm" variant="destructive" disabled={busyId === request.id} onClick={() => act(request, "reject")}>
                  <XCircle className="size-4" />
                  {r.reject}
                </Button>
                <Button size="sm" variant="outline" disabled={busyId === request.id} onClick={() => act(request, "refund")}>
                  <Banknote className="size-4" />
                  {r.markRefunded}
                </Button>
              </div>
            )}
            {request.status === "approved" && (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" disabled={busyId === request.id} onClick={() => act(request, "refund")}>
                  {busyId === request.id ? <Loader2 className="size-4 animate-spin" /> : <Banknote className="size-4" />}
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
