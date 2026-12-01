"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { CheckCheck, Inbox, Loader2, Mail } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/lib/i18n"
import { adminFetch, adminErrorText } from "@/components/admin/api"

type MessageRow = {
  id: string
  name: string
  email: string
  topic: "order" | "selling" | "wholesale" | "other"
  orderId: string | null
  message: string
  status: "new" | "handled"
  createdAtMs: number | null
}

/** Pure data fetch (no setState) — usable from effects and handlers alike. */
const fetchMessages = async (): Promise<MessageRow[]> => {
  const data = await adminFetch<{ success?: boolean; messages?: MessageRow[] }>("/api/admin/messages")
  return data.messages ?? []
}

const markHandled = async (id: string): Promise<void> => {
  await adminFetch("/api/admin/messages", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, status: "handled" }),
  })
}

export function AdminMessagesTab() {
  const { t, lang } = useLanguage()
  const [messages, setMessages] = useState<MessageRow[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string[]>([])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const rows = await fetchMessages()
        if (!cancelled) setMessages(rows)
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

  const handleMarkHandled = async (message: MessageRow) => {
    if (busy.includes(message.id)) return
    setBusy((b) => [...b, message.id])
    try {
      await markHandled(message.id)
      setMessages((rows) =>
        rows.map((row) => (row.id === message.id ? { ...row, status: "handled" } : row)),
      )
      toast.success(t.admin.messages.handledToast)
    } catch (error) {
      toast.error(adminErrorText(error, t.admin.errors))
    } finally {
      setBusy((b) => b.filter((id) => id !== message.id))
    }
  }

  const topicBadge: Record<MessageRow["topic"], string> = {
    order: "bg-blue-50 text-blue-700 ring-blue-600/20",
    selling: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
    wholesale: "bg-violet-50 text-violet-700 ring-violet-600/20",
    other: "bg-muted text-muted-foreground ring-border",
  }

  const topicLabel: Record<MessageRow["topic"], string> = {
    order: t.contact.topicOrder,
    selling: t.contact.topicSelling,
    wholesale: t.contact.topicWholesale,
    other: t.contact.topicOther,
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-border bg-background p-12" role="status">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (messages.length === 0) {
    return (
      <div className="rounded-2xl border border-border bg-background p-12 text-center">
        <Inbox className="mx-auto mb-3 size-12 text-muted-foreground/40" />
        <p className="text-muted-foreground">{t.admin.messages.empty}</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {messages.map((message) => (
        <div
          key={message.id}
          className={`rounded-2xl border bg-background p-5 shadow-sm ${
            message.status === "new" ? "border-primary/40" : "border-border opacity-80"
          }`}
        >
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${topicBadge[message.topic]}`}
            >
              {topicLabel[message.topic]}
            </span>
            {message.status === "new" ? (
              <span className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                {t.admin.messages.new}
              </span>
            ) : null}
            <span className="text-xs text-muted-foreground">
              {message.createdAtMs
                ? new Date(message.createdAtMs).toLocaleString(lang === "ar" ? "ar-JO" : "en-GB")
                : ""}
            </span>
            {message.status === "new" ? (
              <Button
                variant="outline"
                size="sm"
                className="ms-auto"
                disabled={busy.includes(message.id)}
                onClick={() => handleMarkHandled(message)}
              >
                {busy.includes(message.id) ? (
                  <Loader2 className="size-4 mr-2 rtl:ml-2 rtl:mr-0 animate-spin" />
                ) : (
                  <CheckCheck className="size-4 mr-2 rtl:ml-2 rtl:mr-0" />
                )}
                {t.admin.messages.markHandled}
              </Button>
            ) : null}
          </div>

          <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="font-semibold">{message.name}</span>
            <span className="inline-flex items-center gap-1 text-muted-foreground" dir="ltr">
              <Mail className="size-3.5" />
              {message.email}
            </span>
            {message.orderId ? (
              <span className="font-mono text-xs text-muted-foreground" dir="ltr">
                {message.orderId}
              </span>
            ) : null}
          </div>

          <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
            {message.message}
          </p>
        </div>
      ))}
    </div>
  )
}
