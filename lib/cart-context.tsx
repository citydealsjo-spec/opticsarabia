"use client"

import { createContext, useContext, useState, useEffect, type ReactNode } from "react"
import { trackAddToCart } from "@/lib/analytics"
import type { PrescriptionInput } from "@/lib/prescription"

export interface CartItem {
  id: string // product id, or `productId::variantId` for variant lines
  name: string
  price: number
  imageUrl?: string
  shopId: string
  shopName: string
  city: string
  quantity: number
  stock?: number
  /** Present on variant lines — display label of the chosen variant. */
  variantLabel?: string
  /** Present on prescription-enabled products — lens details captured at add time. */
  prescription?: PrescriptionInput
}

export type AddToCartResult =
  | { ok: true }
  | { ok: false; reason: "out_of_stock" | "stock_limit"; stock: number }

/** Product shape accepted by addToCart (extra fields are ignored). */
export type CartProduct = {
  id: string // product id, or `productId::variantId` for variant lines
  name: string
  price: number
  imageUrl?: string
  stock?: number
  variantLabel?: string
  prescription?: PrescriptionInput
}

interface CartContextType {
  items: CartItem[]
  addToCart: (
    product: CartProduct,
    shopId: string,
    shopName: string,
    city: string,
    /** How many units to add in this call (defaults to 1). */
    quantity?: number,
  ) => AddToCartResult
  updateQuantity: (productId: string, quantity: number) => void
  removeFromCart: (productId: string) => void
  clearCart: () => void
  cartTotal: number
  cartItemCount: number
}

const CartContext = createContext<CartContextType>({
  items: [],
  addToCart: () => ({ ok: false, reason: "out_of_stock", stock: 0 }),
  updateQuantity: () => {},
  removeFromCart: () => {},
  clearCart: () => {},
  cartTotal: 0,
  cartItemCount: 0,
})

const CART_STORAGE_KEY = "nazarat_cart"

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([])

  // Rehydrate the cart from localStorage after mount (avoids SSR hydration
  // mismatch — server always renders an empty cart).
  useEffect(() => {
    const saved = localStorage.getItem(CART_STORAGE_KEY)
    if (!saved) return
    try {
      const parsed = JSON.parse(saved) as CartItem[]
      if (Array.isArray(parsed)) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setItems(parsed)
      }
    } catch {
      localStorage.removeItem(CART_STORAGE_KEY)
    }
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items))
    } catch {
      // storage full / private mode — cart just won't persist
    }
  }, [items])

  const addToCart = (
    product: CartProduct,
    shopId: string,
    shopName: string,
    city: string,
    quantity = 1,
  ): AddToCartResult => {
    const qty = Math.max(1, Math.floor(Number.isFinite(quantity) ? quantity : 1))
    const exists = items.find((i) => i.id === product.id)
    // Static / platform products report no stock cap.
    const stockLimit =
      typeof product.stock === "number" && Number.isFinite(product.stock)
        ? product.stock
        : Infinity

    if (stockLimit <= 0) {
      return { ok: false, reason: "out_of_stock", stock: 0 }
    }

    // Requesting more than available (now, or on top of what's already in the
    // cart) is refused rather than silently clamped.
    if (qty > stockLimit || (exists && exists.quantity + qty > stockLimit)) {
      return { ok: false, reason: "stock_limit", stock: stockLimit }
    }

    trackAddToCart({
      id: product.id,
      name: product.name,
      price: product.price,
      quantity: qty,
    })

    if (exists) {
      setItems((prev) =>
        prev.map((i) => (i.id === product.id ? { ...i, quantity: i.quantity + qty } : i)),
      )
    } else {
      setItems((prev) => [
        ...prev,
        {
          id: product.id,
          name: product.name,
          price: product.price,
          imageUrl: product.imageUrl,
          shopId,
          shopName,
          city,
          quantity: qty,
          stock: Number.isFinite(stockLimit) ? stockLimit : undefined,
          variantLabel: product.variantLabel,
          prescription: product.prescription,
        },
      ])
    }

    return { ok: true }
  }

  const updateQuantity = (productId: string, quantity: number) => {
    setItems((prev) =>
      prev.flatMap((i) => {
        if (i.id !== productId) return [i]
        const cap = i.stock ?? Number.MAX_SAFE_INTEGER
        const next = Math.max(1, Math.min(quantity, cap))
        return [{ ...i, quantity: next }]
      }),
    )
  }

  const removeFromCart = (id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id))
  }

  const clearCart = () => setItems([])

  const cartTotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0)
  const cartItemCount = items.reduce((sum, item) => sum + item.quantity, 0)

  return (
    <CartContext.Provider
      value={{ items, addToCart, updateQuantity, removeFromCart, clearCart, cartTotal, cartItemCount }}
    >
      {children}
    </CartContext.Provider>
  )
}

export const useCart = () => useContext(CartContext)
