import { describe, it, expect } from "vitest"
import {
  canCancelOrder,
  canReturnOrder,
  canTransitionReturn,
  computeRefundAmount,
  isFullRefund,
  orderRefundableTotal,
  returnWindowDaysFromEnv,
  validateReturnDraft,
  DEFAULT_RETURN_WINDOW_DAYS,
  RETURN_TRANSITIONS,
} from "@/lib/returns"

const DAY = 24 * 60 * 60 * 1000

function order(overrides: Partial<Parameters<typeof canCancelOrder>[0]> = {}) {
  return {
    status: "delivered",
    total: 100,
    items: [
      { id: "i1", name: "Frame A", price: 60, quantity: 1 },
      { id: "i2", name: "Lens B", price: 40, quantity: 1 },
    ],
    updatedAtMs: Date.now() - 3 * DAY,
    ...overrides,
  }
}

describe("canCancelOrder", () => {
  it("allows cancelling pending/confirmed orders", () => {
    expect(canCancelOrder(order({ status: "pending" }))).toBe(true)
    expect(canCancelOrder(order({ status: "confirmed" }))).toBe(true)
  })
  it("blocks delivered/cancelled/pending_payment orders", () => {
    expect(canCancelOrder(order({ status: "delivered" }))).toBe(false)
    expect(canCancelOrder(order({ status: "cancelled" }))).toBe(false)
    expect(canCancelOrder(order({ status: "pending_payment" }))).toBe(false)
  })
})

describe("canReturnOrder", () => {
  it("allows returns within the window after delivery", () => {
    expect(canReturnOrder(order(), Date.now())).toBe(true)
  })
  it("blocks returns after the window", () => {
    expect(canReturnOrder(order(), Date.now() + (DEFAULT_RETURN_WINDOW_DAYS + 1) * DAY)).toBe(false)
  })
  it("respects a custom window", () => {
    const now = Date.now()
    const o = order({ updatedAtMs: now - 20 * DAY })
    expect(canReturnOrder(o, now, 30)).toBe(true)
    expect(canReturnOrder(o, now, 14)).toBe(false)
  })
  it("blocks non-delivered orders and missing dates", () => {
    expect(canReturnOrder(order({ status: "confirmed" }))).toBe(false)
    expect(canReturnOrder(order({ updatedAtMs: undefined }))).toBe(false)
  })
})

describe("refund math", () => {
  it("full refund = remaining total", () => {
    expect(computeRefundAmount(order())).toBe(100)
  })

  it("partial refund sums selected items", () => {
    expect(computeRefundAmount(order(), ["i1"])).toBe(60)
  })

  it("subtracts already-refunded amounts", () => {
    const o = order({ refundedAmount: 60 })
    expect(orderRefundableTotal(o)).toBe(40)
    expect(computeRefundAmount(o)).toBe(40)
    expect(computeRefundAmount(o, ["i1"])).toBe(40) // capped at remaining
  })

  it("isFullRefund compares against remaining total", () => {
    expect(isFullRefund(order(), 100)).toBe(true)
    expect(isFullRefund(order(), 99.999)).toBe(false) // not within rounding epsilon
    expect(isFullRefund(order({ refundedAmount: 60 }), 40)).toBe(true)
    expect(isFullRefund(order(), 60)).toBe(false)
  })
})

describe("returnWindowDaysFromEnv", () => {
  it("parses valid values", () => {
    expect(returnWindowDaysFromEnv("30")).toBe(30)
  })
  it("falls back to default and clamps absurd values", () => {
    expect(returnWindowDaysFromEnv(undefined)).toBe(DEFAULT_RETURN_WINDOW_DAYS)
    expect(returnWindowDaysFromEnv("0")).toBe(DEFAULT_RETURN_WINDOW_DAYS)
    expect(returnWindowDaysFromEnv("365")).toBe(90)
  })
})

describe("state machine", () => {
  it("requested can be approved/rejected/cancelled", () => {
    expect(canTransitionReturn("requested", "approved")).toBe(true)
    expect(canTransitionReturn("requested", "rejected")).toBe(true)
    expect(canTransitionReturn("requested", "cancelled")).toBe(true)
    expect(canTransitionReturn("requested", "refunded")).toBe(false) // must be approved first
  })
  it("approved can be refunded or rejected", () => {
    expect(canTransitionReturn("approved", "refunded")).toBe(true)
    expect(canTransitionReturn("approved", "rejected")).toBe(true)
    expect(canTransitionReturn("approved", "cancelled")).toBe(false)
  })
  it("terminal states are terminal", () => {
    for (const status of ["rejected", "refunded", "cancelled"] as const) {
      expect(RETURN_TRANSITIONS[status]).toHaveLength(0)
    }
  })
})

describe("validateReturnDraft", () => {
  const valid = { orderId: "ord1", type: "return" as const, reason: "Frame did not fit" }

  it("accepts a valid draft", () => {
    expect(validateReturnDraft(valid).ok).toBe(true)
  })
  it("rejects short/long reasons", () => {
    expect(validateReturnDraft({ ...valid, reason: "abc" }).ok).toBe(false)
    expect(validateReturnDraft({ ...valid, reason: "x".repeat(1001) }).ok).toBe(false)
  })
  it("rejects invalid types and empty order ids", () => {
    expect(validateReturnDraft({ ...valid, type: "swap" as never }).ok).toBe(false)
    expect(validateReturnDraft({ ...valid, orderId: "" }).ok).toBe(false)
  })
})
