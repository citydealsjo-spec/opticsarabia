"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { MapPin, Plus, Trash2, Pencil } from "lucide-react"
import { doc, getDoc, serverTimestamp, updateDoc } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/lib/i18n"
import { GOVERNORATE_KEYS } from "@/lib/shipping"
import {
  MAX_ADDRESSES,
  makeAddressId,
  parseAddresses,
  removeAddress,
  sanitizeAddress,
  upsertAddress,
  type SavedAddress,
} from "@/lib/addresses"

const inputClass =
  "w-full rounded-lg border border-border bg-background px-4 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"

type Draft = {
  id: string | null
  label: string
  name: string
  phone: string
  governorate: string
  addressLine: string
}

const emptyDraft: Draft = {
  id: null,
  label: "",
  name: "",
  phone: "",
  governorate: "amman",
  addressLine: "",
}

/** Load the signed-in user's saved addresses (their own users/{uid} doc). */
async function fetchAddresses(uid: string): Promise<SavedAddress[]> {
  const snap = await getDoc(doc(db, "users", uid))
  return parseAddresses(snap.data()?.addresses)
}

/** Persist the next address list to the user's own profile document. */
async function saveAddresses(uid: string, next: SavedAddress[]): Promise<void> {
  await updateDoc(doc(db, "users", uid), {
    addresses: next,
    updatedAt: serverTimestamp(),
  })
}

/**
 * Address book panel for the account page: list, add, edit and delete
 * delivery addresses (max 5). Only the owner can read or write the list.
 */
export function AddressesPanel({ uid }: { uid: string }) {
  const { t } = useLanguage()
  const s = t.addresses
  const [addresses, setAddresses] = useState<SavedAddress[]>([])
  const [loading, setLoading] = useState(true)
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetchAddresses(uid)
      .then((list) => {
        if (!cancelled) setAddresses(list)
      })
      .catch((error) => {
        console.error("Failed to load addresses:", error)
        if (!cancelled) toast.error(s.loadFailed ?? "Failed to load addresses.")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [uid, s.loadFailed])

  const startAdd = () => {
    if (addresses.length >= MAX_ADDRESSES) {
      toast.error(s.maxReached)
      return
    }
    setDraft(emptyDraft)
    setEditing(true)
  }

  const startEdit = (address: SavedAddress) => {
    setDraft({
      id: address.id,
      label: address.label,
      name: address.name,
      phone: address.phone,
      governorate: address.governorate,
      addressLine: address.addressLine,
    })
    setEditing(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving || !uid) return

    const sanitized = sanitizeAddress({
      id: draft.id ?? makeAddressId(),
      label: draft.label,
      name: draft.name,
      phone: draft.phone,
      governorate: draft.governorate,
      addressLine: draft.addressLine,
    })
    if (!sanitized) {
      toast.error(s.invalid)
      return
    }

    setSaving(true)
    const next = upsertAddress(addresses, sanitized)
    try {
      await saveAddresses(uid, next)
      setAddresses(next)
      setDraft(emptyDraft)
      setEditing(false)
      toast.success(s.savedToast)
    } catch (error) {
      console.error("Failed to save address:", error)
      toast.error(s.invalid ?? "Failed to save the address.")
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (address: SavedAddress) => {
    if (!uid) return
    const next = removeAddress(addresses, address.id)
    try {
      await saveAddresses(uid, next)
      setAddresses(next)
      toast.success(s.deletedToast)
      if (draft.id === address.id) {
        setDraft(emptyDraft)
        setEditing(false)
      }
    } catch (error) {
      console.error("Failed to delete address:", error)
      toast.error(s.invalid ?? "Failed to delete the address.")
    }
  }

  return (
    <div className="bg-background rounded-2xl border border-border shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-border bg-muted/20 flex items-center justify-between gap-2">
        <h2 className="text-xl font-semibold flex items-center gap-2">
          <MapPin className="size-5 text-primary" />
          {s.title}
          {addresses.length > 0 ? (
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
              {addresses.length}/{MAX_ADDRESSES}
            </span>
          ) : null}
        </h2>
        {!editing ? (
          <Button type="button" variant="outline" size="sm" onClick={startAdd}>
            <Plus className="size-4" />
            {s.addTitle}
          </Button>
        ) : null}
      </div>

      {loading ? (
        <div className="p-6 text-center text-sm text-muted-foreground" role="status">
          {s.title}…
        </div>
      ) : addresses.length === 0 && !editing ? (
        <div className="p-8 text-center text-muted-foreground">
          <MapPin className="size-10 mx-auto text-muted-foreground/30 mb-3" />
          <p className="text-sm font-medium">{s.empty}</p>
          <p className="text-sm mt-1">{s.emptyHint}</p>
        </div>
      ) : (
        <div className="p-4 sm:p-6 space-y-4">
          {addresses.length > 0 ? (
            <ul className="divide-y divide-border rounded-xl border border-border">
              {addresses.map((address) => (
                <li key={address.id} className="p-4 flex items-start gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm">
                      {address.label}
                      <span className="text-muted-foreground font-normal ms-2">
                        {t.shipping.governorates[address.governorate]}
                      </span>
                    </p>
                    <p className="text-sm text-muted-foreground">{address.name}</p>
                    <p className="text-sm text-muted-foreground" dir="ltr">
                      {address.phone}
                    </p>
                    <p className="text-sm text-muted-foreground">{address.addressLine}</p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={s.editTitle}
                      onClick={() => startEdit(address)}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={s.delete}
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => void handleDelete(address)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}

          {editing ? (
            <form onSubmit={handleSave} className="space-y-3 rounded-xl border border-border p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="addr-label" className="text-sm font-medium mb-1 block">
                    {s.label}
                  </label>
                  <input
                    id="addr-label"
                    type="text"
                    maxLength={40}
                    placeholder={s.labelPlaceholder}
                    value={draft.label}
                    onChange={(e) => setDraft({ ...draft, label: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="addr-gov" className="text-sm font-medium mb-1 block">
                    {s.governorate}
                  </label>
                  <select
                    id="addr-gov"
                    value={draft.governorate}
                    onChange={(e) => setDraft({ ...draft, governorate: e.target.value })}
                    className={inputClass}
                  >
                    {GOVERNORATE_KEYS.map((gov) => (
                      <option key={gov} value={gov}>
                        {t.shipping.governorates[gov]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="addr-name" className="text-sm font-medium mb-1 block">
                    {s.name}
                  </label>
                  <input
                    id="addr-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="addr-phone" className="text-sm font-medium mb-1 block">
                    {s.phone}
                  </label>
                  <input
                    id="addr-phone"
                    type="tel"
                    required
                    dir="ltr"
                    placeholder="+962 7X XXX XXXX"
                    value={draft.phone}
                    onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                    className={inputClass}
                  />
                </div>
              </div>
              <div>
                <label htmlFor="addr-line" className="text-sm font-medium mb-1 block">
                  {s.addressLine}
                </label>
                <textarea
                  id="addr-line"
                  required
                  minLength={5}
                  maxLength={300}
                  rows={2}
                  value={draft.addressLine}
                  onChange={(e) => setDraft({ ...draft, addressLine: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div className="flex gap-2 justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setEditing(false)
                    setDraft(emptyDraft)
                  }}
                >
                  {t.invoice.back}
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? s.saving : s.save}
                </Button>
              </div>
            </form>
          ) : null}
        </div>
      )}
    </div>
  )
}
