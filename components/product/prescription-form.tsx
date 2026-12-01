"use client"

import { useId, useState, useEffect } from "react"
import { Copy } from "lucide-react"
import { useLanguage } from "@/lib/i18n"
import type { PrescriptionEye, PrescriptionInput } from "@/lib/prescription"

const inputClass =
  "w-full rounded-lg border border-border bg-background px-2.5 py-2 text-sm tabular-nums focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"

/** Optometry abbreviations are identical in Arabic and English — and they fit. */
const fieldLabels = { sphere: "SPH", cylinder: "CYL", axis: "AXIS" }

export type EyeDraft = { sphere: string; cylinder: string; axis: string }
export type PrescriptionDraft = {
  mode: "details" | "contact"
  od: EyeDraft
  os: EyeDraft
  pd: string
  notes: string
}

export const emptyPrescriptionDraft: PrescriptionDraft = {
  mode: "details",
  od: { sphere: "", cylinder: "", axis: "" },
  os: { sphere: "", cylinder: "", axis: "" },
  pd: "",
  notes: "",
}

function parseEye(draft: EyeDraft): PrescriptionEye | null {
  // `Number("")` is 0 — without this guard an untouched form silently became
  // a "0.00 / 0.00 × 0" prescription on the order.
  if (draft.sphere.trim() === "" || draft.cylinder.trim() === "" || draft.axis.trim() === "") {
    return null
  }
  const sphere = Number(draft.sphere)
  const cylinder = Number(draft.cylinder)
  const axis = Number(draft.axis)
  if (!Number.isFinite(sphere) || !Number.isFinite(cylinder) || !Number.isFinite(axis)) return null
  return { sphere, cylinder, axis }
}

export function draftToPrescription(draft: PrescriptionDraft): PrescriptionInput | null {
  if (draft.mode === "contact") return { mode: "contact" }
  const od = parseEye(draft.od)
  const os = parseEye(draft.os)
  if (!od || !os) return null
  const pd = draft.pd.trim() === "" ? undefined : Number(draft.pd)
  if (pd !== undefined && !Number.isFinite(pd)) return null
  return {
    mode: "details",
    details: {
      od,
      os,
      ...(pd !== undefined ? { pd } : {}),
      ...(draft.notes.trim() ? { notes: draft.notes.trim().slice(0, 300) } : {}),
    },
  }
}

function EyeFields({
  label,
  values,
  onChange,
  disabled,
}: {
  label: string
  values: EyeDraft
  onChange: (next: EyeDraft) => void
  disabled?: boolean
}) {
  const id = useId()
  const fields: Array<{ key: keyof EyeDraft; step: string; min: string; max: string; placeholder: string }> = [
    { key: "sphere", step: "0.25", min: "-30", max: "30", placeholder: "-0.00" },
    { key: "cylinder", step: "0.25", min: "-30", max: "30", placeholder: "-0.00" },
    { key: "axis", step: "1", min: "0", max: "180", placeholder: "0" },
  ]

  return (
    <div className={`rounded-xl border border-border bg-background/60 p-3 ${disabled ? "opacity-75" : ""}`}>
      <p className="mb-2 text-xs font-semibold text-foreground">{label}</p>
      <div className="grid grid-cols-3 gap-1.5">
        {fields.map((field) => (
          <div key={field.key}>
            <label
              htmlFor={`${id}-${field.key}`}
              className="mb-1 block text-[10px] font-semibold tracking-wide text-muted-foreground"
            >
              {fieldLabels[field.key]}
            </label>
            <input
              id={`${id}-${field.key}`}
              type="number"
              step={field.step}
              min={field.min}
              max={field.max}
              required
              disabled={disabled}
              value={values[field.key]}
              onChange={(e) => onChange({ ...values, [field.key]: e.target.value })}
              className={inputClass}
              dir="ltr"
              placeholder={field.placeholder}
            />
          </div>
        ))}
      </div>
    </div>
  )
}

export function PrescriptionForm({
  draft,
  onChange,
  invalid,
}: {
  draft: PrescriptionDraft
  onChange: (next: PrescriptionDraft) => void
  invalid: boolean
}) {
  const { t, lang } = useLanguage()
  const id = useId()
  const [sameEye, setSameEye] = useState(false)

  useEffect(() => {
    if (sameEye) {
      onChange({ ...draft, os: { ...draft.od } })
    }
    // intentionally only react to sameEye toggle; od syncing handled in handler
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sameEye])

  const updateOd = (od: EyeDraft) => {
    if (sameEye) onChange({ ...draft, od, os: { ...od } })
    else onChange({ ...draft, od })
  }

  const sameEyeLabel = lang === "ar" ? "العين اليسرى مطابقة لليمين" : "Left eye same as right"
  const sameEyeHint = lang === "ar" ? "انسخ قيم OD إلى OS تلقائياً" : "Copy OD values to OS automatically"

  const modeCard = (mode: PrescriptionDraft["mode"], title: string, desc: string) => {
    const active = draft.mode === mode
    return (
      <button
        type="button"
        aria-pressed={active}
        onClick={() => onChange({ ...draft, mode })}
        className={`rounded-xl border p-3 text-start transition-all ${
          active
            ? "border-primary bg-primary/5 shadow-sm"
            : "border-border bg-background hover:border-primary/40"
        }`}
      >
        <span className="block text-xs font-semibold text-foreground">{title}</span>
        <span className="mt-1 block text-[11px] leading-snug text-muted-foreground">{desc}</span>
      </button>
    )
  }

  return (
    <div
      className={`rounded-2xl border p-3.5 transition-colors ${
        invalid ? "border-destructive/60 bg-destructive/5" : "border-border bg-muted/30"
      }`}
    >
      <div className="grid gap-2 sm:grid-cols-2">
        {modeCard("details", t.prescription.enterNow, t.prescription.enterNowDesc)}
        {modeCard("contact", t.prescription.sendLater, t.prescription.sendLaterDesc)}
      </div>

      {draft.mode === "details" ? (
        <div className="mt-3 space-y-2.5">
          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-background px-3 py-2.5 text-xs">
            <input
              type="checkbox"
              checked={sameEye}
              onChange={(e) => setSameEye(e.target.checked)}
              className="size-4 shrink-0 rounded border-border text-primary accent-primary"
            />
            <span className="min-w-0 flex-1">
              <span className="block font-medium text-foreground">{sameEyeLabel}</span>
              <span className="block text-[11px] text-muted-foreground">{sameEyeHint}</span>
            </span>
            <Copy className="size-4 shrink-0 text-muted-foreground" />
          </label>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <EyeFields
              label={t.prescription.od}
              values={draft.od}
              onChange={updateOd}
            />
            <EyeFields
              label={t.prescription.os}
              values={sameEye ? draft.od : draft.os}
              onChange={(os) => onChange({ ...draft, os })}
              disabled={sameEye}
            />
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-border bg-background p-3">
              <label
                htmlFor={`${id}-pd`}
                className="mb-1 block text-xs font-semibold text-foreground"
              >
                {t.prescription.pd}
              </label>
              <input
                id={`${id}-pd`}
                type="number"
                step="1"
                min="20"
                max="90"
                value={draft.pd}
                onChange={(e) => onChange({ ...draft, pd: e.target.value })}
                className={inputClass}
                dir="ltr"
                placeholder="62"
              />
              <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                {t.prescription.pdHint}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-background p-3">
              <label
                htmlFor={`${id}-notes`}
                className="mb-1 block text-xs font-semibold text-foreground"
              >
                {t.prescription.notes}
              </label>
              <input
                id={`${id}-notes`}
                type="text"
                maxLength={300}
                value={draft.notes}
                onChange={(e) => onChange({ ...draft, notes: e.target.value })}
                placeholder={t.prescription.notesPlaceholder}
                className={inputClass}
              />
              <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                {lang === "ar" ? "اختياري - أي ملاحظات للعدسة" : "Optional - any lens notes"}
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {invalid ? (
        <p className="mt-2.5 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive" role="alert">
          {t.prescription.invalid}
        </p>
      ) : null}
    </div>
  )
}
