/**
 * Vendor money-flow ledger.
 *
 * Every order event writes immutable `ledger_entries` documents. Each entry
 * carries a SIGNED amount in JOD from the vendor's point of view:
 *   positive → credits the vendor (they earned money)
 *   negative → debits the vendor (commission owed / refund / payout)
 *
 * Card orders:    the platform collects the gross amount, keeps the
 *                 commission and owes the vendor the net  → +net entry.
 * COD orders:     the vendor collects the gross amount in cash and owes the
 *                 platform the commission                 → -commission entry.
 * Refunds:        card refunds debit the vendor's net; COD refunds reverse
 *                 the commission the vendor would have owed.
 * Payouts:        money actually transferred to the vendor → -amount entry.
 *
 * A vendor's payable balance = sum(entry.amount). Positive balance means the
 * platform owes the vendor; negative means the vendor owes the platform.
 */

export const LEDGER_ENTRY_KINDS = [
  "sale_card", // card order: vendor credited the net amount
  "sale_cod_commission", // COD order: vendor owes platform commission
  "refund_card", // card refund: vendor's net taken back
  "refund_cod_commission", // COD refund: commission owed is reversed
  "payout", // money paid out to the vendor
  "adjustment", // manual admin correction (signed)
] as const
export type LedgerEntryKind = (typeof LEDGER_ENTRY_KINDS)[number]

export type LedgerEntry = {
  vendorId: string
  orderId?: string
  cartGroupId?: string
  kind: LedgerEntryKind
  /** Signed JOD amount: + credit to vendor, − debit. */
  amount: number
  /** Order gross the entry was computed from (context for audits). */
  gross?: number
  commission?: number
  net?: number
  note?: string
  createdAt?: unknown
}

/** Platform default commission rate (10%) — override with DEFAULT_COMMISSION_RATE. */
export const DEFAULT_COMMISSION_RATE = 0.1

export function clampCommissionRate(
  rate: unknown,
  fallback: number = DEFAULT_COMMISSION_RATE,
): number {
  const value = typeof rate === "number" ? rate : Number.NaN
  if (!Number.isFinite(value)) return fallback
  if (value < 0) return 0
  if (value > 0.5) return 0.5 // hard safety ceiling: max 50%
  return value
}

export function commissionRateFromEnv(env: string | undefined): number {
  const parsed = Number.parseFloat(env ?? "")
  return clampCommissionRate(Number.isFinite(parsed) ? parsed : undefined)
}

export type OrderMoneySplit = {
  gross: number
  commission: number
  net: number
}

/** Split an order total into gross / commission / net. */
export function splitOrderMoney(total: number, commissionRate: number): OrderMoneySplit {
  const gross = Math.max(0, Number(total.toFixed(3)))
  const commission = Math.round(gross * commissionRate * 1000) / 1000
  return { gross, commission, net: Math.round((gross - commission) * 1000) / 1000 }
}

/**
 * Ledger entries for a newly (to-be-)confirmed order.
 * The static platform shop is excluded — it is not a payable vendor.
 */
export function entriesForOrder(
  order: { total: number },
  commissionRate: number,
  paymentMethod: "cod" | "card",
): { split: OrderMoneySplit; entries: Array<Omit<LedgerEntry, "vendorId">> } {
  const split = splitOrderMoney(order.total, commissionRate)
  if (paymentMethod === "card") {
    return {
      split,
      entries: [
        {
          kind: "sale_card",
          amount: split.net,
          gross: split.gross,
          commission: split.commission,
          net: split.net,
        },
      ],
    }
  }
  return {
    split,
    entries: [
      {
        kind: "sale_cod_commission",
        amount: -split.commission,
        gross: split.gross,
        commission: split.commission,
        net: split.net,
      },
    ],
  }
}

/**
 * Ledger entries for a refund of `refundAmount` against an order originally
 * settled with `commissionRate`.
 */
export function entriesForRefund(
  refundAmount: number,
  commissionRate: number,
  paymentMethod: "cod" | "card",
): Array<Omit<LedgerEntry, "vendorId">> {
  const amount = Math.max(0, Number(refundAmount.toFixed(3)))
  const { split } = { split: splitOrderMoney(amount, commissionRate) }
  if (amount === 0) return []
  if (paymentMethod === "card") {
    return [
      {
        kind: "refund_card",
        amount: -split.net,
        gross: split.gross,
        commission: split.commission,
        net: split.net,
      },
    ]
  }
  return [
    {
      kind: "refund_cod_commission",
      amount: split.commission,
      gross: split.gross,
      commission: split.commission,
      net: split.net,
    },
  ]
}

export type LedgerSummary = {
  /** Signed payable balance (positive = platform owes vendor). */
  balance: number
  lifetimeGross: number
  lifetimeCommission: number
  lifetimeNet: number
  payoutsTotal: number
  entriesCount: number
}

export function summarizeLedger(entries: Array<Pick<LedgerEntry, "amount" | "gross" | "commission" | "net" | "kind">>): LedgerSummary {
  const summary: LedgerSummary = {
    balance: 0,
    lifetimeGross: 0,
    lifetimeCommission: 0,
    lifetimeNet: 0,
    payoutsTotal: 0,
    entriesCount: entries.length,
  }
  for (const entry of entries) {
    summary.balance = Math.round((summary.balance + entry.amount) * 1000) / 1000
    if (entry.kind === "sale_card" || entry.kind === "sale_cod_commission") {
      summary.lifetimeGross += entry.gross ?? 0
      summary.lifetimeCommission += entry.commission ?? 0
      summary.lifetimeNet += entry.net ?? 0
    }
    if (entry.kind === "payout") summary.payoutsTotal += Math.abs(entry.amount)
  }
  summary.lifetimeGross = Math.round(summary.lifetimeGross * 1000) / 1000
  summary.lifetimeCommission = Math.round(summary.lifetimeCommission * 1000) / 1000
  summary.lifetimeNet = Math.round(summary.lifetimeNet * 1000) / 1000
  summary.payoutsTotal = Math.round(summary.payoutsTotal * 1000) / 1000
  return summary
}

/** Validate a manual payout against the vendor's current balance. */
export function validatePayout(
  amount: number,
  summary: Pick<LedgerSummary, "balance">,
): { ok: true; amount: number } | { ok: false; error: "invalid_amount" | "exceeds_balance" } {
  const rounded = Math.round(Number(amount) * 1000) / 1000
  if (!Number.isFinite(rounded) || rounded <= 0) return { ok: false, error: "invalid_amount" }
  if (rounded > summary.balance + 1e-9) return { ok: false, error: "exceeds_balance" }
  return { ok: true, amount: rounded }
}
