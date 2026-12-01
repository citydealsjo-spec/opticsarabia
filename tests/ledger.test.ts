import { describe, it, expect } from "vitest"
import {
  clampCommissionRate,
  commissionRateFromEnv,
  entriesForOrder,
  entriesForRefund,
  splitOrderMoney,
  summarizeLedger,
  validatePayout,
  DEFAULT_COMMISSION_RATE,
} from "@/lib/ledger"

describe("clampCommissionRate", () => {
  it("keeps valid rates", () => {
    expect(clampCommissionRate(0.15)).toBe(0.15)
    expect(clampCommissionRate(0)).toBe(0)
  })
  it("clamps out-of-range and invalid values", () => {
    expect(clampCommissionRate(-0.5)).toBe(0)
    expect(clampCommissionRate(0.9)).toBe(0.5)
    expect(clampCommissionRate("nope")).toBe(DEFAULT_COMMISSION_RATE)
    expect(clampCommissionRate(undefined, 0.2)).toBe(0.2)
  })
  it("parses env values safely", () => {
    expect(commissionRateFromEnv("0.25")).toBe(0.25)
    expect(commissionRateFromEnv("")).toBe(DEFAULT_COMMISSION_RATE)
    expect(commissionRateFromEnv("abc")).toBe(DEFAULT_COMMISSION_RATE)
    expect(commissionRateFromEnv("9")).toBe(0.5) // 900% clamped to the ceiling
  })
})

describe("splitOrderMoney", () => {
  it("splits gross/commission/net with JOD precision", () => {
    const split = splitOrderMoney(99.999, 0.1)
    expect(split.gross).toBeCloseTo(99.999, 3)
    expect(split.commission).toBeCloseTo(10.0, 3)
    expect(split.net).toBeCloseTo(89.999, 3)
    expect(split.gross - split.commission - split.net).toBeLessThan(0.001)
  })
})

describe("entriesForOrder", () => {
  it("card orders credit the vendor the net", () => {
    const { split, entries } = entriesForOrder({ total: 100 }, 0.1, "card")
    expect(entries).toHaveLength(1)
    expect(entries[0].kind).toBe("sale_card")
    expect(entries[0].amount).toBe(split.net)
    expect(entries[0].amount).toBeCloseTo(90, 2)
  })

  it("COD orders debit the vendor the commission", () => {
    const { entries } = entriesForOrder({ total: 100 }, 0.1, "cod")
    expect(entries).toHaveLength(1)
    expect(entries[0].kind).toBe("sale_cod_commission")
    expect(entries[0].amount).toBeCloseTo(-10, 2)
  })
})

describe("entriesForRefund", () => {
  it("card refunds take back the vendor's net", () => {
    const entries = entriesForRefund(50, 0.1, "card")
    expect(entries[0].kind).toBe("refund_card")
    expect(entries[0].amount).toBeCloseTo(-45, 2)
  })
  it("COD refunds reverse the commission", () => {
    const entries = entriesForRefund(50, 0.1, "cod")
    expect(entries[0].kind).toBe("refund_cod_commission")
    expect(entries[0].amount).toBeCloseTo(5, 2)
  })
  it("zero refunds produce no entries", () => {
    expect(entriesForRefund(0, 0.1, "card")).toHaveLength(0)
  })
})

describe("summarizeLedger", () => {
  const entries = [
    { kind: "sale_card" as const, amount: 90, gross: 100, commission: 10, net: 90 },
    { kind: "sale_cod_commission" as const, amount: -10, gross: 100, commission: 10, net: 90 },
    { kind: "refund_card" as const, amount: -45, gross: 50, commission: 5, net: 45 },
    { kind: "payout" as const, amount: -20 },
  ]

  it("computes balance and lifetime totals", () => {
    const summary = summarizeLedger(entries)
    expect(summary.balance).toBeCloseTo(15, 2)
    expect(summary.lifetimeGross).toBeCloseTo(200, 2)
    expect(summary.lifetimeCommission).toBeCloseTo(20, 2)
    expect(summary.lifetimeNet).toBeCloseTo(180, 2)
    expect(summary.payoutsTotal).toBeCloseTo(20, 2)
    expect(summary.entriesCount).toBe(4)
  })

  it("refund entries do not count toward lifetime sales", () => {
    const summary = summarizeLedger([entries[2]])
    expect(summary.lifetimeGross).toBe(0)
    expect(summary.balance).toBeCloseTo(-45, 2)
  })
})

describe("validatePayout", () => {
  it("accepts payouts within balance", () => {
    expect(validatePayout(15, { balance: 15 })).toEqual({ ok: true, amount: 15 })
    expect(validatePayout(10, { balance: 15 })).toEqual({ ok: true, amount: 10 })
  })
  it("rejects zero/negative and exceeding payouts", () => {
    expect(validatePayout(0, { balance: 15 }).ok).toBe(false)
    expect(validatePayout(-5, { balance: 15 }).ok).toBe(false)
    expect(validatePayout(15.01, { balance: 15 })).toEqual({ ok: false, error: "exceeds_balance" })
  })
})
