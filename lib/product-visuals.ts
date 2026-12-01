import { Contact, Droplet, Eye, Glasses, Sparkles, Sun, type LucideIcon } from "lucide-react"

/**
 * Placeholder artwork per catalog category. Products without a photo still
 * need to look designed — a flat grey box reads as broken, while a tinted
 * gradient plus the right icon keeps the card on-brand.
 */
export const categoryVisuals: Record<string, { icon: LucideIcon; deco?: LucideIcon }> = {
  eyeglasses: { icon: Glasses, deco: Sparkles },
  sunglasses: { icon: Sun, deco: Eye },
  contacts: { icon: Contact, deco: Droplet },
}

export function visualsFor(category: string): { icon: LucideIcon; deco?: LucideIcon } {
  return categoryVisuals[category] ?? { icon: Glasses, deco: undefined }
}

/** Soft category tint for surfaces that can't show a product photo. */
export function placeholderGradient(category: string): string {
  const tints: Record<string, [string, string]> = {
    eyeglasses: ["#eef3f8", "#c9dae8"],
    sunglasses: ["#f5f1ea", "#e3d5c1"],
    contacts: ["#eaf5f7", "#cadee5"],
  }
  const [from, to] = tints[category] ?? ["#e5e7eb", "#d5dae0"]
  return `linear-gradient(135deg, ${from}, ${to})`
}
