"use client"

import { Heart } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/lib/i18n"
import { useWishlist, type WishlistToggleInput } from "@/lib/wishlist-context"

/**
 * Heart toggle used on the product page and product cards. Filled when the
 * product is saved; prompts sign-in for guests (handled inside the provider).
 */
export function WishlistHeartButton({
  item,
  className = "",
  size = "size-4",
}: {
  item: WishlistToggleInput
  className?: string
  size?: string
}) {
  const { has, toggle } = useWishlist()
  const saved = has(item.productId)
  const { t } = useLanguage()

  return (
    <Button
      variant="outline"
      size="icon"
      aria-label={saved ? t.wishlist.removeFrom : t.wishlist.addTo}
      aria-pressed={saved}
      className={`${className} ${saved ? "text-red-500 border-red-200 hover:text-red-600 hover:bg-red-50" : ""}`}
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        void toggle(item)
      }}
    >
      <Heart className={`${size} ${saved ? "fill-current" : ""}`} />
    </Button>
  )
}
