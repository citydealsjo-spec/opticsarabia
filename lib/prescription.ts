/**
 * Prescription capture for eyewear — pure helpers + schema.
 *
 * Vendors mark a product as `prescription: true` ("can be fitted with
 * prescription lenses"). When buying such a product the customer either
 * enters their prescription (OD/OS sphere, cylinder, axis + optional PD and
 * notes) or chooses "I'll send it later" (the shop contacts them via
 * WhatsApp to collect the details).
 *
 * The data is captured on the cart line, validated again server-side by
 * zod in the checkout schema, and stored on the order line so the vendor
 * can produce the lenses. It never influences pricing.
 */

import { z } from "zod"

export const SPH_RANGE = { min: -30, max: 30 } as const
export const AXIS_RANGE = { min: 0, max: 180 } as const
export const PD_RANGE = { min: 20, max: 90 } as const
export const PRESCRIPTION_NOTES_MAX = 300

/** One eye's measured values. */
export type PrescriptionEye = {
  sphere: number
  cylinder: number
  axis: number
}

export type PrescriptionDetails = {
  /** Oculus Dexter — right eye. */
  od: PrescriptionEye
  /** Oculus Sinister — left eye. */
  os: PrescriptionEye
  /** Pupillary distance, millimetres. */
  pd?: number
  notes?: string
}

/** What the customer picked for a prescription-enabled product. */
export type PrescriptionInput =
  | { mode: "details"; details: PrescriptionDetails }
  | { mode: "contact" }

const eyeSchema = z.object({
  sphere: z.number().finite().min(SPH_RANGE.min).max(SPH_RANGE.max),
  cylinder: z.number().finite().min(SPH_RANGE.min).max(SPH_RANGE.max),
  axis: z.number().int().min(AXIS_RANGE.min).max(AXIS_RANGE.max),
})

export const prescriptionDetailsSchema = z.object({
  od: eyeSchema,
  os: eyeSchema,
  pd: z.number().finite().min(PD_RANGE.min).max(PD_RANGE.max).optional(),
  notes: z.string().trim().max(PRESCRIPTION_NOTES_MAX).optional(),
})

export const prescriptionSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("contact") }),
  z.object({ mode: z.literal("details"), details: prescriptionDetailsSchema }),
])

function formatEye(eye: PrescriptionEye): string {
  const sph = eye.sphere.toFixed(2)
  const cyl = eye.cylinder.toFixed(2)
  return `SPH ${sph} / CYL ${cyl} × ${eye.axis}`
}

/** Compact single-line summary, e.g. `OD -2.50/-1.00×90 · OS -1.75/× · PD 62`. */
export function formatPrescriptionSummary(input: PrescriptionInput): string {
  if (input.mode === "contact") return "contact-later"
  const { od, os, pd, notes } = input.details
  const compact = (eye: PrescriptionEye) =>
    `${eye.sphere.toFixed(2)}/${eye.cylinder.toFixed(2)}×${eye.axis}`
  const parts = [`OD ${compact(od)}`, `OS ${compact(os)}`]
  if (typeof pd === "number") parts.push(`PD ${Math.round(pd)}`)
  if (notes) parts.push(`“${notes}”`)
  return parts.join(" · ")
}

/** Structured rows for the vendor/customer detail views. */
export function prescriptionRows(
  input: PrescriptionInput,
): Array<{ label: string; value: string }> {
  if (input.mode === "contact") {
    return [{ label: "MODE", value: "Will send the prescription later (contact customer)" }]
  }
  const { od, os, pd, notes } = input.details
  const rows = [
    { label: "OD (right)", value: formatEye(od) },
    { label: "OS (left)", value: formatEye(os) },
  ]
  if (typeof pd === "number") rows.push({ label: "PD", value: `${Math.round(pd)} mm` })
  if (notes) rows.push({ label: "Notes", value: notes })
  return rows
}

/**
 * Parse an unknown value into a PrescriptionInput (from a Firestore order
 * line or localStorage cart). Returns null when the shape is invalid — a
 * broken value must render as "not provided", never crash the page.
 */
export function normalizePrescription(raw: unknown): PrescriptionInput | null {
  if (!raw || typeof raw !== "object") return null
  const parsed = prescriptionSchema.safeParse(raw)
  return parsed.success ? parsed.data : null
}
