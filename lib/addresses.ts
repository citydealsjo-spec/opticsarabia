/**
 * Buyer address book — pure helpers.
 *
 * Saved addresses live on the buyer's own profile document
 * (`users/{uid}.addresses`, capped at MAX_ADDRESSES). Only the owner can
 * read or write them (Firestore rules); the cart page offers them as a
 * one-click way to fill the delivery form.
 */

import { isValidGovernorate, type Governorate } from "./shipping"

export type SavedAddress = {
  id: string
  label: string
  name: string
  phone: string
  governorate: Governorate
  addressLine: string
}

export const MAX_ADDRESSES = 5

export const LABEL_MAX = 40
export const NAME_MAX = 100
export const ADDRESS_MIN = 5
export const ADDRESS_MAX = 300

const DEFAULT_LABEL = "Home"

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : ""
}

/** Looser than the OTP normalization: accepts local/international formats. */
export function isValidPhoneLoose(value: string): boolean {
  return /^\+?[\d\s()-]{7,20}$/.test(value.trim())
}

/**
 * Validate + normalize one address. Returns null when a required field is
 * missing/invalid — bad entries are dropped rather than crashing a form.
 */
export function sanitizeAddress(raw: unknown): SavedAddress | null {
  if (typeof raw !== "object" || raw === null) return null
  const data = raw as Record<string, unknown>

  const label = cleanText(data.label, LABEL_MAX) || DEFAULT_LABEL
  const name = cleanText(data.name, NAME_MAX)
  const phone = cleanText(data.phone, 20)
  const governorate = typeof data.governorate === "string" ? data.governorate : ""
  const addressLine = cleanText(data.addressLine, ADDRESS_MAX)

  if (name.length < 2) return null
  if (!isValidPhoneLoose(phone)) return null
  if (!isValidGovernorate(governorate)) return null
  if (addressLine.length < ADDRESS_MIN) return null

  return {
    id: cleanText(data.id, 40) || makeAddressId(),
    label,
    name,
    phone,
    governorate,
    addressLine,
  }
}

/** Parse the raw `users/{uid}.addresses` array: sanitized, capped, valid only. */
export function parseAddresses(raw: unknown): SavedAddress[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((entry) => sanitizeAddress(entry))
    .filter((entry): entry is SavedAddress => entry !== null)
    .slice(0, MAX_ADDRESSES)
}

/** New unique address id (timestamp + randomness, safe for display too). */
export function makeAddressId(): string {
  return `addr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

/** Insert/update an address list entry (cap enforced; new ids allowed through). */
export function upsertAddress(existing: SavedAddress[], next: SavedAddress): SavedAddress[] {
  const kept = existing.some((a) => a.id === next.id)
    ? existing.map((a) => (a.id === next.id ? next : a))
    : [...existing, next]
  return kept.slice(-MAX_ADDRESSES)
}

/** Remove an address by id (no-op when absent). */
export function removeAddress(existing: SavedAddress[], id: string): SavedAddress[] {
  return existing.filter((a) => a.id !== id)
}
