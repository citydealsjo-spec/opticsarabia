/**
 * Transactional email helpers (Resend).
 *
 * Shared by checkout, payment webhooks and return-request flows. All
 * interpolated user input must go through `escapeHtml`.
 */

import { Resend } from "resend"
import { escapeHtml } from "./checkout-schema"

const FROM = () => process.env.RESEND_FROM ?? "Orders <orders@resend.dev>"

export async function sendEmail(opts: {
  to: string
  subject: string
  html: string
}): Promise<{ ok: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) return { ok: false, error: "RESEND_API_KEY not set" }
  try {
    const resend = new Resend(apiKey)
    await resend.emails.send({ from: FROM(), to: opts.to, subject: opts.subject, html: opts.html })
    return { ok: true }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "send failed" }
  }
}

export { escapeHtml }

export function orderLinesHtml(lines: Array<{ name: string; price: number; quantity: number }>): string {
  const rows = lines
    .map(
      (line) =>
        `<tr><td style="padding:6px 12px;border-bottom:1px solid #eee;">${escapeHtml(line.name)} × ${line.quantity}</td>` +
        `<td style="padding:6px 12px;border-bottom:1px solid #eee;text-align:right;">${(line.price * line.quantity).toFixed(2)} JOD</td></tr>`,
    )
    .join("")
  return `<table style="border-collapse:collapse;font-family:sans-serif;">${rows}</table>`
}

/** One-time welcome email — sent after a user's profile is first created. */
export function welcomeEmail(opts: { name: string }): string {
  const safeName = escapeHtml(opts.name || "there")
  return (
    `<div style="font-family:sans-serif;max-width:520px;margin:0 auto;color:#0f172a;">` +
    `<h2 style="margin:0 0 12px;">Welcome to NazaratJO</h2>` +
    `<p>Hi ${safeName},</p>` +
    `<p>Your account is ready. You can now browse eyeglasses, sunglasses and contact lenses from trusted opticians across Jordan, save delivery addresses to your address book, and track every order in one place.</p>` +
    `<p style="font-weight:bold;">أهلاً بك في نظاراتي</p>` +
    `<p dir="rtl" style="margin-top:4px;">مرحباً ${safeName}، حسابك جاهز الآن. يمكنك تصفّح النظارات الطبية والشمسي والعدسات اللاصقة من أفضل محلات البصريات في الأردن، وحفظ عناوين التوصيل، ومتابعة طلباتك كلها من مكان واحد.</p>` +
    `<hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;" />` +
    `<p style="color:#64748b;font-size:13px;margin:0;">NazaratJO — The Jordan Optics Marketplace</p>` +
    `</div>`
  )
}

/** Buyer confirmation — used for both COD and paid-online orders. */
export function buyerOrderEmail(opts: {
  buyerName: string
  cartGroupId: string
  totalAmount: number
  address: string
  paymentMethod: "cod" | "card"
}): string {
  const safeName = escapeHtml(opts.buyerName)
  const safeAddress = escapeHtml(opts.address)
  const paymentLine =
    opts.paymentMethod === "card"
      ? "<p>Payment: paid online by card.</p>"
      : "<p>Payment: cash on delivery (COD).</p>"
  return (
    `<p>Hi ${safeName},</p>` +
    `<p>Your order for <strong>${opts.totalAmount.toFixed(2)} JOD</strong> has been received and is being processed by the vendor(s)!</p>` +
    `<p>Order reference: ${escapeHtml(opts.cartGroupId)}</p>` +
    `<p>Delivery Address: ${safeAddress}</p>` +
    paymentLine +
    `<p>Thank you for shopping with NazaratJO.</p>`
  )
}

export function vendorOrderEmail(opts: {
  buyerName: string
  cartGroupId: string
  total: number
  itemCount: number
  paymentMethod: "cod" | "card"
}): string {
  const paymentLine =
    opts.paymentMethod === "card"
      ? " (paid online — the platform will settle your earnings to your payout balance)"
      : " (cash on delivery)"
  return (
    `<p>You have received a new order from ${escapeHtml(opts.buyerName)}.</p>` +
    `<p><strong>Total: ${opts.total.toFixed(2)} JOD</strong> (${opts.itemCount} item(s))${paymentLine}</p>` +
    `<p>Please log in to your vendor dashboard to view the full details and update the order status.</p>`
  )
}

/** Notify the customer about a return/cancellation decision. */
export function returnDecisionEmail(opts: {
  buyerName: string
  requestId: string
  approved: boolean
  refunded: boolean
  amount: number
}): string {
  const safeName = escapeHtml(opts.buyerName)
  if (opts.refunded) {
    return (
      `<p>Hi ${safeName},</p>` +
      `<p>Your request <strong>${escapeHtml(opts.requestId)}</strong> has been completed and ` +
      `<strong>${opts.amount.toFixed(2)} JOD</strong> has been refunded to you.</p>` +
      `<p>Thank you for shopping with NazaratJO.</p>`
    )
  }
  if (opts.approved) {
    return (
      `<p>Hi ${safeName},</p>` +
      `<p>Your request <strong>${escapeHtml(opts.requestId)}</strong> has been approved. ` +
      `The vendor will contact you to arrange the ${opts.amount.toFixed(2)} JOD refund.</p>`
    )
  }
  return (
    `<p>Hi ${safeName},</p>` +
    `<p>Unfortunately your request <strong>${escapeHtml(opts.requestId)}</strong> was not approved. ` +
    `You can reply to this email to reach support.</p>`
  )
}
