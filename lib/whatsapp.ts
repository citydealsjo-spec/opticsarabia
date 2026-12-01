/**
 * WhatsApp deep links for customer support.
 *
 * The platform support number comes from `NEXT_PUBLIC_SUPPORT_WHATSAPP`
 * (E.164-ish, e.g. "+962790000000" or "0790000000"). Vendors may later store
 * their own numbers in their profile — the normalizer below already accepts
 * bare local Jordanian numbers and prefixes the country code.
 */

const DEFAULT_COUNTRY_CODE = "962"

/** Digits-only phone with an explicit country code, or "" when unusable. */
export function normalizeWhatsappPhone(raw: string | undefined | null): string {
  const digits = (raw ?? "").replace(/\D+/g, "")
  if (!digits) return ""
  if (digits.startsWith("00")) return digits.slice(2)
  if (digits.startsWith("0")) return DEFAULT_COUNTRY_CODE + digits.slice(1)
  return digits
}

/** Build a wa.me link with an optional prefilled message; "" when no number. */
export function waLink(phone: string | undefined | null, message?: string): string {
  const normalized = normalizeWhatsappPhone(phone)
  if (!normalized) return ""
  const query = message ? `?text=${encodeURIComponent(message)}` : ""
  return `https://wa.me/${normalized}${query}`
}

/** The platform support number from the environment, digits normalized. */
export function supportWhatsappPhone(): string {
  return normalizeWhatsappPhone(process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP)
}
