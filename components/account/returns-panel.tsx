"use client"

import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import {
  collection,
  query,
  where,
  orderBy,
  getDocs,
  addDoc,
  serverTimestamp,
} from "firebase/firestore"
import { auth, db } from "@/lib/firebase"
import { RotateCcw, Ban, Loader2, Undo2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/lib/i18n"
import {
  canCancelOrder,
  canReturnOrder,
  computeRefundAmount,
  validateReturnDraft,
  RETURN_STATUS_LABELS,
  RETURN_TYPE_LABELS,
  type ReturnStatus,
  type ReturnType,
} from "@/lib/returns"

export type AccountOrder = {
  id: string
  cartGroupId?: string
  shopId: string
  status: string
  total: number
  refundedAmount?: number
  paymentMethod?: string
  items: Array<{ id: string; name: string; price: number; quantity: number }>
  createdAt?: { seconds: number; nanoseconds: number } | null
  updatedAt?: { seconds: number; nanoseconds: number } | null
}

type ReturnRequest = {
  id: string
  orderId: string
  type: ReturnType
  reason: string
  status: ReturnStatus
  refundAmount?: number
  resolutionNote?: string
  createdAt?: { seconds: number; nanoseconds: number } | null
}

const inputClass =
  "w-full rounded-lg border border-border bg-background px-4 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"

function ms(ts: { seconds: number; nanoseconds: number } | null | undefined): number | undefined {
  return ts ? ts.seconds * 1000 : undefined
}

export function ReturnsPanel({ orders }: { orders: AccountOrder[] }) {
  const { t, lang } = useLanguage()
  const r = t.returns
  const [requests, setRequests] = useState<ReturnRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [dialogOrder, setDialogOrder] = useState<AccountOrder | null>(null)
  const [dialogType, setDialogType] = useState<ReturnType>("return")
  const [reason, setReason] = useState("")
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    const user = auth.currentUser
    if (!user) return
    let cancelled = false
    ;(async () => {
      try {
        const q = query(
          collection(db, "return_requests"),
          where("customerId", "==", user.uid),
          orderBy("createdAt", "desc"),
        )
        const snap = await getDocs(q)
        if (!cancelled) {
          setRequests(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReturnRequest, "id">) })),
          )
        }
      } catch (error) {
        console.error("Failed to load return requests", error)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const eligible = useMemo(
    () =>
      orders.map((order) => ({
        // evaluated per render pass so the policy window stays fresh
        order,
        canCancel: canCancelOrder({
          status: order.status,
          total: order.total,
          items: order.items,
          updatedAtMs: ms(order.updatedAt),
        }),
        canReturn: canReturnOrder({
          status: order.status,
          total: order.total,
          items: order.items,
          updatedAtMs: ms(order.updatedAt),
        }),
      })),
    [orders],
  )

  const submitRequest = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!dialogOrder) return
    const user = auth.currentUser
    if (!user) return

    const draft = {
      orderId: dialogOrder.id,
      type: dialogType,
      reason,
      itemIds: [] as string[],
    }
    const validation = validateReturnDraft(draft)
    if (!validation.ok) {
      toast.error(r.invalidReason)
      return
    }

    setSubmitting(true)
    try {
      await addDoc(collection(db, "return_requests"), {
        orderId: dialogOrder.id,
        cartGroupId: dialogOrder.cartGroupId ?? null,
        customerId: user.uid,
        customerName: user.displayName ?? "",
        customerEmail: user.email ?? "",
        shopId: dialogOrder.shopId,
        items: dialogOrder.items,
        itemIds: draft.itemIds,
        refundAmount: computeRefundAmount(
          {
            status: dialogOrder.status,
            total: dialogOrder.total,
            items: dialogOrder.items,
            refundedAmount: dialogOrder.refundedAmount,
          },
          draft.itemIds,
        ),
        type: dialogType,
        reason: draft.reason.trim(),
        status: "requested",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
      toast.success(r.requestSent)
      setDialogOrder(null)
      setReason("")
      // refresh list
      const q = query(
        collection(db, "return_requests"),
        where("customerId", "==", user.uid),
        orderBy("createdAt", "desc"),
      )
      const snap = await getDocs(q)
      setRequests(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReturnRequest, "id">) })))
    } catch (error) {
      console.error("Failed to submit return request", error)
      toast.error(r.requestFailed)
    } finally {
      setSubmitting(false)
    }
  }

  const cancelRequest = async (requestId: string) => {
    const user = auth.currentUser
    if (!user) return
    try {
      const token = await user.getIdToken()
      const res = await fetch(`/api/returns/${requestId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "cancel" }),
      })
      const data = (await res.json()) as { success?: boolean; error?: string }
      if (!res.ok || !data.success) throw new Error(data.error ?? "Failed")
      setRequests((list) =>
        list.map((item) => (item.id === requestId ? { ...item, status: "cancelled" } : item)),
      )
      toast.success(r.requestCancelled)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : r.requestFailed)
    }
  }

  return (
    <div className="grid gap-6">
      {/* Per-order actions */}
      <div className="bg-background rounded-2xl border border-border shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-border bg-muted/20">
          <h2 className="text-xl font-semibold">{r.actionsTitle}</h2>
        </div>
        {eligible.filter((entry) => entry.canCancel || entry.canReturn).length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">{r.noneEligible}</p>
        ) : (
          <ul className="divide-y divide-border">
            {eligible
              .filter((entry) => entry.canCancel || entry.canReturn)
              .map(({ order, canCancel, canReturn }) => (
                <li key={order.id} className="p-4 sm:px-6 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono text-sm font-medium truncate">#{order.id.slice(0, 10)}…</p>
                    <p className="text-xs text-muted-foreground">
                      {order.total.toFixed(2)} JOD · {order.items.length} items
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {canCancel && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setDialogOrder(order)
                          setDialogType("cancellation")
                        }}
                      >
                        <Ban className="size-4" />
                        {r.requestCancel}
                      </Button>
                    )}
                    {canReturn && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setDialogOrder(order)
                          setDialogType("return")
                        }}
                      >
                        <RotateCcw className="size-4" />
                        {r.requestReturn}
                      </Button>
                    )}
                  </div>
                </li>
              ))}
          </ul>
        )}
      </div>

      {/* My requests */}
      <div className="bg-background rounded-2xl border border-border shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-border bg-muted/20">
          <h2 className="text-xl font-semibold">{r.myRequests}</h2>
        </div>
        {loading ? (
          <p className="p-8 text-center text-sm text-muted-foreground">…</p>
        ) : requests.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">{r.noRequests}</p>
        ) : (
          <ul className="divide-y divide-border">
            {requests.map((request) => {
              const labels = RETURN_STATUS_LABELS[request.status]
              const type = RETURN_TYPE_LABELS[request.type]
              return (
                <li key={request.id} className="p-4 sm:px-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <span className="font-medium text-sm">
                      {type[lang]} · #{request.orderId.slice(0, 10)}…
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(request.status)}`}
                    >
                      {labels[lang]}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground line-clamp-2 mb-1">“{request.reason}”</p>
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-muted-foreground">
                      {request.createdAt
                        ? new Date(request.createdAt.seconds * 1000).toLocaleDateString()
                        : ""}
                      {typeof request.refundAmount === "number"
                        ? ` · ${request.refundAmount.toFixed(2)} JOD`
                        : ""}
                    </p>
                    {request.status === "requested" && (
                      <Button size="xs" variant="ghost" onClick={() => cancelRequest(request.id)}>
                        <Undo2 className="size-3.5" />
                        {r.cancelRequestBtn}
                      </Button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {/* Request dialog */}
      {dialogOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => e.target === e.currentTarget && setDialogOrder(null)}
        >
          <form
            onSubmit={submitRequest}
            className="w-full max-w-md rounded-2xl bg-background border border-border p-6 space-y-4 shadow-xl"
          >
            <h3 className="text-lg font-semibold">
              {dialogType === "return" ? r.requestReturn : r.requestCancel}
            </h3>
            <p className="text-sm text-muted-foreground">
              {dialogType === "return" ? r.returnWindowNote : r.cancelNote}
            </p>
            <div>
              <label htmlFor="ret-reason" className="text-sm font-medium block mb-1">
                {r.reason}
              </label>
              <textarea
                id="ret-reason"
                required
                rows={4}
                minLength={5}
                maxLength={1000}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={r.reasonPlaceholder}
                className={inputClass}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setDialogOrder(null)}>
                {r.close}
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
                {r.submitRequest}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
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
