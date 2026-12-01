import { NextResponse } from "next/server"
import { isCardPaymentEnabled } from "@/lib/payments"

export const runtime = "nodejs"

/**
 * Public payment capabilities for the cart page.
 * The gateway secret never leaves the server — only this boolean does.
 */
export async function GET() {
  return NextResponse.json(
    { cardEnabled: isCardPaymentEnabled(), codOtpRequired: true },
    { headers: { "cache-control": "no-store" } },
  )
}
