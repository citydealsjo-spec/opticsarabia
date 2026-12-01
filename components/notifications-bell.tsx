"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  where,
  serverTimestamp,
} from "firebase/firestore"
import { AlertTriangle, Bell, CheckCheck, Package, RotateCcw, ShoppingBag, Star } from "lucide-react"
import { auth, db } from "@/lib/firebase"
import { onAuthStateChanged } from "firebase/auth"
import { useLanguage, type Lang } from "@/lib/i18n"
import {
  NOTIFICATION_LIMIT,
  unreadCount,
  type AppNotification,
} from "@/lib/notifications"

function relativeTime(
  notification: AppNotification,
  lang: Lang,
  labels: { justNow: string; minutesAgo: string; hoursAgo: string; daysAgo: string },
): string {
  if (!notification.createdAt) return ""
  const diffMs = Date.now() - notification.createdAt.seconds * 1000
  const minutes = Math.floor(diffMs / 60_000)
  if (minutes < 1) return labels.justNow
  if (minutes < 60) return labels.minutesAgo.replace("{n}", String(minutes))
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return labels.hoursAgo.replace("{n}", String(hours))
  const days = Math.floor(hours / 24)
  return labels.daysAgo.replace("{n}", String(days))
}

function TypeIcon({ type }: { type: AppNotification["type"] }) {
  switch (type) {
    case "new_order":
      return <ShoppingBag className="size-4 shrink-0" />
    case "return_decision":
      return <RotateCcw className="size-4 shrink-0" />
    case "order_placed":
      return <Package className="size-4 shrink-0" />
    case "low_stock":
      return <AlertTriangle className="size-4 shrink-0" />
    default:
      return <Star className="size-4 shrink-0" />
  }
}

/**
 * Header notification bell: live onSnapshot of the signed-in user's
 * notifications (newest 20), unread badge, dropdown list and mark-as-read.
 */
export function NotificationsBell() {
  const { t, lang } = useLanguage()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<AppNotification[]>([])
  const [connected, setConnected] = useState(false)
  const [markingAll, setMarkingAll] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  // Subscribe to the signed-in user's notifications.
  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      setConnected(false)
      setItems([])
      if (!user) return
      const q = query(
        collection(db, "notifications"),
        where("userId", "==", user.uid),
        orderBy("createdAt", "desc"),
        limit(NOTIFICATION_LIMIT),
      )
      const unsubscribeSnap = onSnapshot(
        q,
        (snap) => {
          const next = snap.docs.map((d) => {
            const data = d.data()
            return {
              id: d.id,
              userId: String(data.userId ?? ""),
              type: (data.type ?? "order_status") as AppNotification["type"],
              titleAr: String(data.titleAr ?? ""),
              titleEn: String(data.titleEn ?? ""),
              bodyAr: data.bodyAr ? String(data.bodyAr) : undefined,
              bodyEn: data.bodyEn ? String(data.bodyEn) : undefined,
              orderId: data.orderId ? String(data.orderId) : undefined,
              read: data.read === true,
              createdAt:
                data.createdAt && typeof data.createdAt.seconds === "number"
                  ? { seconds: data.createdAt.seconds, nanoseconds: data.createdAt.nanoseconds ?? 0 }
                  : null,
            } satisfies AppNotification
          })
          setItems(next)
          setConnected(true)
        },
        (error) => {
          // Most common cause: the composite index is not deployed yet.
          console.error("[notifications] Snapshot failed:", error)
          setConnected(true)
        },
      )
      // Re-run cleanup when the auth user changes: store the unsubscribe on
      // the auth callback so each user gets a fresh snapshot listener.
      ;(unsubscribeAuth as unknown as { snap?: () => void }).snap = unsubscribeSnap
    })

    return () => {
      const stored = (unsubscribeAuth as unknown as { snap?: () => void }).snap
      stored?.()
      unsubscribeAuth()
    }
  }, [])

  // Close the dropdown on outside click.
  useEffect(() => {
    if (!open) return
    const onClick = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener("mousedown", onClick)
    return () => document.removeEventListener("mousedown", onClick)
  }, [open])

  const unread = unreadCount(items)

  const markRead = async (notification: AppNotification) => {
    if (!notification.read) {
      try {
        await updateDoc(doc(db, "notifications", notification.id), {
          read: true,
          updatedAt: serverTimestamp(),
        })
      } catch (error) {
        console.error("[notifications] Mark read failed:", error)
      }
    }
    setOpen(false)
    router.push("/account")
  }

  const markAllRead = async () => {
    const targets = items.filter((n) => !n.read)
    if (targets.length === 0 || markingAll) return
    setMarkingAll(true)
    try {
      await Promise.all(
        targets.map((n) =>
          updateDoc(doc(db, "notifications", n.id), {
            read: true,
            updatedAt: serverTimestamp(),
          }),
        ),
      )
    } catch (error) {
      console.error("[notifications] Mark all read failed:", error)
    } finally {
      setMarkingAll(false)
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={t.notifications.title}
        aria-expanded={open}
        className="relative inline-flex size-9 items-center justify-center rounded-lg border border-border text-foreground transition-colors hover:bg-muted/50"
      >
        <Bell className="size-4" />
        {unread > 0 ? (
          <span
            className="absolute -top-1.5 -end-1.5 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold leading-4 text-primary-foreground"
            aria-label={`${unread} unread notifications`}
          >
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          className="absolute end-0 top-11 z-50 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-border bg-background shadow-lg"
          role="dialog"
          aria-label={t.notifications.title}
        >
          <div className="flex items-center justify-between border-b border-border bg-muted/30 px-4 py-3">
            <span className="text-sm font-semibold">{t.notifications.title}</span>
            {unread > 0 ? (
              <button
                type="button"
                onClick={markAllRead}
                disabled={markingAll}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline disabled:opacity-50"
              >
                <CheckCheck className="size-3.5" />
                {t.notifications.markAllRead}
              </button>
            ) : null}
          </div>

          <div className="max-h-96 overflow-y-auto">
            {!connected ? (
              <div className="px-4 py-8 text-center text-sm text-muted-foreground" role="status">
                {t.notifications.signInPrompt}
              </div>
            ) : items.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <Bell className="mx-auto mb-2 size-8 text-muted-foreground/40" />
                <p className="text-sm font-medium">{t.notifications.empty}</p>
                <p className="mt-1 text-xs text-muted-foreground">{t.notifications.emptyDesc}</p>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {items.map((notification) => (
                  <li key={notification.id}>
                    <button
                      type="button"
                      onClick={() => markRead(notification)}
                      className={`flex w-full items-start gap-3 px-4 py-3 text-start transition-colors hover:bg-muted/40 ${
                        notification.read ? "opacity-70" : ""
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full ${
                          notification.read
                            ? "bg-muted text-muted-foreground"
                            : "bg-primary/10 text-primary"
                        }`}
                      >
                        <TypeIcon type={notification.type} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium">
                            {lang === "ar" ? notification.titleAr : notification.titleEn}
                          </span>
                          {!notification.read ? (
                            <span className="size-2 shrink-0 rounded-full bg-primary" aria-hidden />
                          ) : null}
                        </span>
                        <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">
                          {lang === "ar" ? notification.bodyAr : notification.bodyEn}
                        </span>
                        <span className="mt-1 block text-[11px] text-muted-foreground/80">
                          {relativeTime(notification, lang, {
                            justNow: t.notifications.justNow,
                            minutesAgo: t.notifications.minutesAgo,
                            hoursAgo: t.notifications.hoursAgo,
                            daysAgo: t.notifications.daysAgo,
                          })}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
