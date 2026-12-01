"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { toast } from "sonner"
import { auth, db } from "@/lib/firebase"
import { onAuthStateChanged } from "firebase/auth"
import {
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
  arrayUnion,
  arrayRemove,
  serverTimestamp,
  deleteDoc,
} from "firebase/firestore"
import { useLanguage } from "@/lib/i18n"

/**
 * Per-user wishlist backed by a single Firestore document per buyer:
 * `wishlists/{uid}` → { items: WishlistItem[] }.
 *
 * Writes are atomic arrayUnion/arrayRemove so parallel tabs can't clobber
 * each other. Guests are prompted to sign in (no anonymous wishlists — the
 * account page is the natural place for them).
 */

export type WishlistItem = {
  productId: string
  name: string
  nameEn?: string
  price: number
  imageUrl?: string
  shopId: string
  shopName: string
  addedAt: number
}

export type WishlistToggleInput = Omit<WishlistItem, "addedAt">

const MAX_ITEMS = 200

type WishlistContextValue = {
  items: WishlistItem[]
  ready: boolean
  has: (productId: string) => boolean
  toggle: (item: WishlistToggleInput) => Promise<void>
  remove: (productId: string) => Promise<void>
  clear: () => Promise<void>
}

const WishlistContext = createContext<WishlistContextValue | null>(null)

export function WishlistProvider({ children }: { children: ReactNode }) {
  const { t } = useLanguage()
  const w = t.wishlist
  const [items, setItems] = useState<WishlistItem[]>([])
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (!user) {
        setItems([])
        setReady(true)
        return
      }
      // External-system subscription — Firestore pushes updates as they happen.
      const unsubscribe = onSnapshot(
        doc(db, "wishlists", user.uid),
        (snap) => {
          const data = snap.data()
          const list = Array.isArray(data?.items) ? (data!.items as WishlistItem[]) : []
          setItems(list)
          setReady(true)
        },
        (error) => {
          console.error("[wishlist] Snapshot failed:", error)
          setReady(true)
        },
      )
      return unsubscribe
    })
    return () => unsub()
  }, [])

  const has = useCallback(
    (productId: string) => items.some((i) => i.productId === productId),
    [items],
  )

  const writeItems = useCallback(
    async (uid: string, next: WishlistItem[]) => {
      const ref = doc(db, "wishlists", uid)
      if (next.length === 0) {
        await deleteDoc(ref).catch(() => {
          /* doc may not exist — nothing to clean up */
        })
        return
      }
      await setDoc(ref, { items: next, updatedAt: serverTimestamp() }, { merge: true })
    },
    [],
  )

  const toggle = useCallback(
    async (item: WishlistToggleInput) => {
      const user = auth.currentUser
      if (!user) {
        toast.info(w.signIn, { duration: 6000 })
        return
      }
      const exists = items.some((i) => i.productId === item.productId)
      const ref = doc(db, "wishlists", user.uid)
      try {
        if (exists) {
          await updateDoc(ref, { items: arrayRemove(items.find((i) => i.productId === item.productId)) })
          toast.success(w.removed)
        } else {
          if (items.length >= MAX_ITEMS) {
            toast.error(`${w.title}: ${MAX_ITEMS} max`)
            return
          }
          const full: WishlistItem = { ...item, addedAt: Date.now() }
          if (items.length === 0) {
            // Create the document (arrayUnion on a missing doc also works,
            // but an explicit setDoc keeps first-write validation simple).
            await setDoc(ref, { items: [full], updatedAt: serverTimestamp() })
          } else {
            await updateDoc(ref, { items: arrayUnion(full) })
          }
          toast.success(w.added)
        }
      } catch (error) {
        console.error("[wishlist] Toggle failed:", error)
        toast.error(w.removed)
      }
    },
    [items, w],
  )

  const remove = useCallback(
    async (productId: string) => {
      const user = auth.currentUser
      if (!user) return
      const next = items.filter((i) => i.productId !== productId)
      try {
        await writeItems(user.uid, next)
        toast.success(w.removed)
      } catch (error) {
        console.error("[wishlist] Remove failed:", error)
      }
    },
    [items, writeItems, w],
  )

  const clear = useCallback(async () => {
    const user = auth.currentUser
    if (!user) return
    try {
      await deleteDoc(doc(db, "wishlists", user.uid))
    } catch (error) {
      console.error("[wishlist] Clear failed:", error)
    }
  }, [])

  const value = useMemo<WishlistContextValue>(
    () => ({ items, ready, has, toggle, remove, clear }),
    [items, ready, has, toggle, remove, clear],
  )

  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>
}

export function useWishlist(): WishlistContextValue {
  const ctx = useContext(WishlistContext)
  if (!ctx) throw new Error("useWishlist must be used within a WishlistProvider")
  return ctx
}
