import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { FieldValue, type Firestore } from "firebase-admin/firestore"
import { getAdminDb, requireAdmin } from "@/lib/admin-db"
import { summarizeLedger, validatePayout, type LedgerEntry } from "@/lib/ledger"

export const runtime = "nodejs"

const createSchema = z.object({
  vendorId: z.string().trim().min(1).max(128),
  amount: z.number().positive().max(1_000_000),
  note: z.string().trim().max(500).optional(),
})

/** GET — every shop vendor with their ledger summary + payout history. */
export async function GET(req: NextRequest) {
  const guard = await requireAdmin(req)
  if (!guard.ok) {
    return NextResponse.json({ success: false, error: guard.error }, { status: guard.status })
  }

  let db: Firestore
  try {
    db = getAdminDb()
  } catch {
    return NextResponse.json({ success: false, error: "Service unavailable." }, { status: 503 })
  }

  const [usersSnap, ledgerSnap, payoutsSnap] = await Promise.all([
    db.collection("users").where("role", "==", "shop").get(),
    db.collection("ledger_entries").get(),
    db.collection("payouts").orderBy("createdAt", "desc").limit(200).get(),
  ])

  const entriesByVendor = new Map<string, LedgerEntry[]>()
  for (const doc of ledgerSnap.docs) {
    const entry = doc.data() as LedgerEntry
    if (!entry.vendorId) continue
    const list = entriesByVendor.get(entry.vendorId) ?? []
    list.push(entry)
    entriesByVendor.set(entry.vendorId, list)
  }

  const vendors = usersSnap.docs.map((doc) => {
    const data = doc.data()
    const entries = entriesByVendor.get(doc.id) ?? []
    return {
      vendorId: doc.id,
      shopName: String(data.shopName ?? data.name ?? doc.id),
      email: String(data.email ?? ""),
      city: String(data.city ?? ""),
      commissionRate: typeof data.commissionRate === "number" ? data.commissionRate : null,
      summary: summarizeLedger(entries),
    }
  })

  const payouts = payoutsSnap.docs.map((doc) => ({ id: doc.id, ...(doc.data() as Record<string, unknown>) }))

  return NextResponse.json({ success: true, vendors, payouts }, { headers: { "cache-control": "no-store" } })
}

/** POST — record a payout to a vendor (marks money as sent). */
export async function POST(req: NextRequest) {
  const guard = await requireAdmin(req)
  if (!guard.ok) {
    return NextResponse.json({ success: false, error: guard.error }, { status: guard.status })
  }

  let body: z.infer<typeof createSchema>
  try {
    body = createSchema.parse(await req.json())
  } catch (error) {
    const message = error instanceof z.ZodError ? error.issues[0]?.message ?? "Invalid request" : "Invalid request"
    return NextResponse.json({ success: false, error: message }, { status: 400 })
  }

  let db: Firestore
  try {
    db = getAdminDb()
  } catch {
    return NextResponse.json({ success: false, error: "Service unavailable." }, { status: 503 })
  }

  const vendorSnap = await db.doc(`users/${body.vendorId}`).get()
  if (!vendorSnap.exists) {
    return NextResponse.json({ success: false, error: "Vendor not found." }, { status: 404 })
  }

  const ledgerSnap = await db.collection("ledger_entries").where("vendorId", "==", body.vendorId).get()
  const summary = summarizeLedger(ledgerSnap.docs.map((d) => d.data() as LedgerEntry))
  const validated = validatePayout(body.amount, summary)
  if (!validated.ok) {
    return NextResponse.json(
      {
        success: false,
        error:
          validated.error === "exceeds_balance"
            ? `Payout exceeds the vendor balance (${summary.balance.toFixed(2)} JOD).`
            : "Invalid payout amount.",
      },
      { status: 409 },
    )
  }

  try {
    await db.runTransaction(async (tx) => {
      const payoutRef = db.collection("payouts").doc()
      tx.set(payoutRef, {
        vendorId: body.vendorId,
        vendorName: String(vendorSnap.data()?.shopName ?? ""),
        amount: validated.amount,
        note: body.note ?? "",
        status: "paid",
        createdBy: guard.uid,
        createdAt: FieldValue.serverTimestamp(),
      })
      tx.set(db.collection("ledger_entries").doc(), {
        vendorId: body.vendorId,
        kind: "payout",
        amount: -validated.amount,
        note: `payout:${payoutRef.id}${body.note ? ` (${body.note})` : ""}`,
        createdAt: FieldValue.serverTimestamp(),
      })
    })
  } catch (error) {
    console.error("[payouts] Creation failed:", error)
    return NextResponse.json({ success: false, error: "Could not record the payout." }, { status: 500 })
  }

  console.info(`[payouts] ${validated.amount} JOD paid to ${body.vendorId} by ${guard.uid}`)
  return NextResponse.json({ success: true, amount: validated.amount })
}
