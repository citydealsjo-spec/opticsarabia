import { describe, it, expect } from "vitest"
import {
  buildNewOrderNotification,
  buildOrderPlacedNotification,
  buildOrderStatusNotification,
  buildReturnDecisionNotification,
  isNotifiableUser,
  unreadCount,
  NOTIFICATION_TYPES,
} from "@/lib/notifications"

describe("buildOrderStatusNotification", () => {
  it("produces a bilingual, unread notification for the buyer", () => {
    const doc = buildOrderStatusNotification({
      buyerId: "buyer-1",
      orderId: "order123456789",
      status: "shipped",
      senderId: "shop-1",
    })
    expect(doc.userId).toBe("buyer-1")
    expect(doc.type).toBe("order_status")
    expect(doc.read).toBe(false)
    expect(doc.titleEn).toBe("Your order is now: Shipped")
    expect(doc.titleAr).toContain("تم الشحن")
    expect(doc.orderId).toBe("order123456789")
  })
  it("uses order ids safely inside bodies", () => {
    const doc = buildOrderStatusNotification({
      buyerId: "b",
      orderId: "abcdefghijklmnop",
      status: "delivered",
      senderId: "s",
    })
    expect(doc.bodyEn).toContain("abcdefgh")
  })
})

describe("buildNewOrderNotification", () => {
  it("notifies the vendor with the order total", () => {
    const doc = buildNewOrderNotification({
      vendorId: "shop-1",
      orderId: "order123456789",
      itemCount: 3,
      total: 45.5,
    })
    expect(doc.userId).toBe("shop-1")
    expect(doc.titleEn).toBe("New order received")
    expect(doc.bodyEn).toContain("45.50 JOD")
    expect(doc.bodyEn).toContain("3 item")
  })
})

describe("buildOrderPlacedNotification", () => {
  it("notifies the buyer", () => {
    const doc = buildOrderPlacedNotification({
      buyerId: "buyer-1",
      orderId: "order123456789",
      itemCount: 2,
      total: 30,
    })
    expect(doc.userId).toBe("buyer-1")
    expect(doc.type).toBe("order_placed")
    expect(doc.bodyEn).toContain("30.00 JOD")
  })
})

describe("buildReturnDecisionNotification", () => {
  it("includes the refund amount when present", () => {
    const doc = buildReturnDecisionNotification({
      buyerId: "buyer-1",
      orderId: "order123456789",
      status: "refunded",
      refundAmount: 12.5,
    })
    expect(doc.type).toBe("return_decision")
    expect(doc.bodyEn).toContain("12.50 JOD")
  })
  it("works without a refund amount", () => {
    const doc = buildReturnDecisionNotification({
      buyerId: "buyer-1",
      orderId: "order123456789",
      status: "rejected",
    })
    expect(doc.bodyEn).toContain("Rejected")
    expect(doc.bodyEn).not.toContain("JOD")
  })
})

describe("unreadCount", () => {
  it("counts only unread items", () => {
    expect(unreadCount([{ read: false }, { read: true }, { read: false }])).toBe(2)
    expect(unreadCount([])).toBe(0)
  })
})

describe("isNotifiableUser", () => {
  it("rejects guest and empty ids", () => {
    expect(isNotifiableUser("guest")).toBe(false)
    expect(isNotifiableUser("")).toBe(false)
    expect(isNotifiableUser(undefined)).toBe(false)
    expect(isNotifiableUser("buyer-1")).toBe(true)
  })
})

describe("NOTIFICATION_TYPES", () => {
  it("covers the five notification kinds", () => {
    expect(NOTIFICATION_TYPES).toEqual([
      "order_status",
      "new_order",
      "order_placed",
      "return_decision",
      "low_stock",
    ])
  })
})
