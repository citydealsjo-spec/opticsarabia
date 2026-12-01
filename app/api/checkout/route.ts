import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { FieldValue, type Firestore } from "firebase-admin/firestore"
import {
  checkoutBodySchema,
  RateLimiter,
  STATIC_SHOP_ID,
  formatMoney,
  type CheckoutItem,
} from "@/lib/checkout-schema"
import { customerProducts } from "@/lib/catalog-data"
import { getAdminDb, uidFromRequest } from "@/lib/admin-db"
import { getPaymentGateway, PAYMENT_CURRENCY } from "@/lib/payments"
import { verifyOtpToken, hashOtpToken, normalizePhone } from "@/lib/otp"
import { commissionRateFromEnv, entriesForOrder, clampCommissionRate } from "@/lib/ledger"
import { normalizeCouponCode, splitDiscountByOrders, validateCoupon, type CouponDoc } from "@/lib/coupons"
import { resolveZone, shippingFeeForZone } from "@/lib/shipping"
import { parseLineId, normalizeVariants } from "@/lib/variants"
import type { PrescriptionInput } from "@/lib/prescription"
import { crossedThreshold, normalizeLowStockThreshold, type StockAlert } from "@/lib/stock"
import {
  buildNewOrderNotification,
  buildOrderPlacedNotification,
  buildLowStockNotification,
  isNotifiableUser,
} from "@/lib/notifications"
import { writeNotifications } from "@/lib/notifications-server"
import { buyerOrderEmail, vendorOrderEmail, sendEmail } from "@/lib/email"

export const runtime = "nodejs"

// ---------------------------------------------------------------------------
// Rate limiting (per instance, best effort) — 5 orders per 10 min per IP
// ---------------------------------------------------------------------------

const limiter = new RateLimiter(5, 10 * 60 * 1000)
let lastCleanup = Date.now()

function clientKey(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for")
  return fwd?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown"
}

// ---------------------------------------------------------------------------
// OTP secret (single-use token verification for COD orders)
// ---------------------------------------------------------------------------

let ephemeralOtpSecret: string | null = null
function otpSecret(): string {
  const configured = process.env.OTP_SECRET?.trim()
  if (configured) return configured
  // Dev fallback: a per-instance secret. Production MUST set OTP_SECRET so
  // tokens stay valid across serverless instances.
  if (!ephemeralOtpSecret) {
    ephemeralOtpSecret = crypto.randomUUID() + crypto.randomUUID()
    console.warn(
      "[checkout] OTP_SECRET is not set — using an ephemeral instance secret. " +
        "Set OTP_SECRET in production so verification tokens survive restarts.",
    )
  }
  return ephemeralOtpSecret
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type OrderLine = {
  id: string
  name: string
  price: number
  quantity: number
  /** Lens details for prescription-enabled products (validated by zod). */
  prescription?: PrescriptionInput
}

type ShopOrder = {
  shopId: string
  items: OrderLine[]
  total: number
  orderId: string
}

/** Server-side price lookup for platform (static catalog) products. */
function staticProductById(id: string) {
  return customerProducts.find((p) => p.id === id)
}

function businessError(statusCode: number, message: string) {
  return Object.assign(new Error(message), { statusCode })
}

function siteUrl(req: NextRequest): string {
  return (
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ??
    `${req.headers.get("origin") ?? `https://${req.headers.get("host") ?? "localhost:3000"}`}`
  )
}

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------

export async function POST(req: NextRequest) {
  // Rate limit before doing any work
  const now = Date.now()
  if (now - lastCleanup > 60_000) {
    limiter.cleanup(now)
    lastCleanup = now
  }
  if (!limiter.allow(clientKey(req), now)) {
    return NextResponse.json(
      { success: false, error: "Too many orders from this address. Please try again later." },
      { status: 429 },
    )
  }

  // Validate input shape first — no Firebase work for malformed requests
  let parsed: ReturnType<typeof checkoutBodySchema.parse>
  try {
    parsed = checkoutBodySchema.parse(await req.json())
  } catch (error) {
    const message =
      error instanceof z.ZodError
        ? error.issues[0]?.message ?? "Invalid request"
        : "Invalid request body"
    return NextResponse.json({ success: false, error: message }, { status: 400 })
  }

  const { items, formData, buyerId, buyerEmail, paymentMethod, otpToken, couponCode, governorate, lang } = parsed
  let buyerIdSafe = buyerId?.trim() || "guest"

  // ---- Buyer identity: a non-guest buyerId must be proven by an ID token ----
  // (otherwise anyone could place orders under another user's account or
  // dodge their own suspension by sending a different id).
  if (buyerIdSafe !== "guest") {
    const verifiedUid = await uidFromRequest(req)
    if (!verifiedUid || verifiedUid !== buyerIdSafe) {
      return NextResponse.json(
        { success: false, error: "Your session has expired. Please sign in again to place this order." },
        { status: 401 },
      )
    }
    buyerIdSafe = verifiedUid
  }

  // ---- Resolve payment availability early ----
  const gateway = getPaymentGateway()
  if (paymentMethod === "card") {
    if (!gateway) {
      return NextResponse.json(
        { success: false, error: "Online payment is not available right now. Please choose cash on delivery." },
        { status: 400 },
      )
    }
    if (!buyerEmail) {
      return NextResponse.json(
        { success: false, error: "An email address is required for card payments." },
        { status: 400 },
      )
    }
  }

  // ---- COD requires a verified phone (anti-fraud for failed deliveries) ----
  if (paymentMethod === "cod") {
    if (!otpToken) {
      return NextResponse.json(
        { success: false, error: "Please verify your phone number before placing a cash-on-delivery order." },
        { status: 400 },
      )
    }
    const secret = otpSecret()
    if (!verifyOtpToken(secret, otpToken, formData.phone, now)) {
      return NextResponse.json(
        { success: false, error: "Your phone verification has expired. Please request a new code." },
        { status: 400 },
      )
    }
  }

  // Deduplicate items by product id and merge quantities (prevents stock bypass)
  const merged = new Map<string, CheckoutItem>()
  for (const item of items) {
    const existing = merged.get(item.id)
    if (existing) {
      existing.quantity += item.quantity
    } else {
      merged.set(item.id, { ...item })
    }
  }
  const mergedItems = [...merged.values()]
  const totalUnits = mergedItems.reduce((sum, i) => sum + i.quantity, 0)
  if (totalUnits > 100) {
    return NextResponse.json(
      { success: false, error: "Order exceeds the maximum of 100 units." },
      { status: 400 },
    )
  }

  // Ensure the admin environment is available before touching Firestore
  let db: Firestore
  try {
    db = getAdminDb()
  } catch (error) {
    console.error("[checkout] Server not configured:", error instanceof Error ? error.message : error)
    return NextResponse.json(
      {
        success: false,
        error:
          "Checkout is not configured on the server. Contact the site administrator.",
      },
      { status: 503 },
    )
  }

  const cartGroupId = `cart_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`
  const staticLines = mergedItems.filter((i) => staticProductById(i.id))
  const shopLines = mergedItems.filter((i) => !staticProductById(i.id))
  const defaultCommission = commissionRateFromEnv(process.env.DEFAULT_COMMISSION_RATE)

  // ---- Suspended buyers cannot place orders (admin control) ----
  if (buyerIdSafe !== "guest") {
    try {
      const buyerProfile = await db.doc(`users/${buyerIdSafe}`).get()
      if (buyerProfile.exists && buyerProfile.data()?.status === "suspended") {
        return NextResponse.json(
          { success: false, error: "This account is suspended. Contact support to reactivate it." },
          { status: 403 },
        )
      }
    } catch (error) {
      // A profile read failure must not block checkout; the transaction below
      // still validates prices/stock authoritatively.
      console.error("Buyer status check failed (non-blocking):", error)
    }
  }

  try {
    const stockAlerts: StockAlert[] = []
    const shopOrders = await db.runTransaction(async (tx) => {
      // ---- Read + validate every shop product inside the transaction ----
      // Cart lines may be composite variant ids (`productId::variantId`).
      const shopLineInfos = shopLines.map((item) => ({ item, ...parseLineId(item.id) }))
      const productRefs = shopLineInfos.map((i) => db.doc(`products/${i.productId}`))
      const vendorIds = [...new Set(shopLines.map((i) => i.shopId))]
      const userRefs = vendorIds.map((id) => db.doc(`users/${id}`))

      const snaps = await tx.getAll(...productRefs, ...userRefs)
      const productSnaps = snaps.slice(0, productRefs.length)
      const userSnaps = snaps.slice(productRefs.length)

      const commissionByShop = new Map<string, number>()
      userSnaps.forEach((snap, index) => {
        const shopId = vendorIds[index]
        const rate = snap.exists ? snap.data()?.commissionRate : undefined
        commissionByShop.set(shopId, clampCommissionRate(rate, defaultCommission))
      })

      const linesByShop = new Map<string, OrderLine[]>()

      for (let idx = 0; idx < shopLineInfos.length; idx++) {
        const { item, productId, variantId } = shopLineInfos[idx]
        const snap = productSnaps[idx]

        if (!snap.exists || !snap.data()) {
          throw businessError(409, `Product ${item.name ?? productId} is no longer available.`)
        }

        const data = snap.data()!
        const productPrice = Number(data.price ?? 0)
        const displayName = String(data.name ?? productId)
        const variants = normalizeVariants(data.variants)

        let linePrice = productPrice
        let lineName = displayName

        if (variants.length > 0) {
          // Variant products: a selection is mandatory and authoritative —
          // stock and pricing live on the chosen variant.
          if (!variantId) {
            throw businessError(409, `Please choose an option for ${displayName}.`)
          }
          const variant = variants.find((v) => v.id === variantId)
          if (!variant) {
            throw businessError(409, `The selected option for ${displayName} is no longer available.`)
          }
          if (variant.stock < item.quantity) {
            throw businessError(
              409,
              `Not enough stock for ${displayName} — ${variant.labelEn}. Only ${variant.stock} left.` +
                (variant.stock === 0 ? " Please remove it from your cart." : ""),
            )
          }
          linePrice = Math.max(0, Math.round((productPrice + variant.priceDelta) * 100) / 100)
          const label = lang === "ar" ? variant.labelAr : variant.labelEn
          lineName = `${displayName} — ${label}`

          // Low-stock watch on the chosen variant (per-product threshold).
          const variantRemaining = variant.stock - item.quantity
          if (
            crossedThreshold(variant.stock, variantRemaining, normalizeLowStockThreshold(data.lowStockThreshold))
          ) {
            stockAlerts.push({
              vendorId: String(data.shopId ?? "unknown"),
              productName: `${displayName} — ${label}`,
              remaining: Math.max(0, variantRemaining),
            })
          }

          // Decrement the variant stock (the product-level `stock` field is
          // ignored for variant products to avoid double-counting).
          tx.update(snap.ref, {
            variants: variants.map((v) =>
              v.id === variantId ? { ...v, stock: v.stock - item.quantity } : v,
            ),
            updatedAt: FieldValue.serverTimestamp(),
          })
        } else {
          const stock = typeof data.stock === "number" ? data.stock : 0
          if (stock < item.quantity) {
            throw businessError(
              409,
              `Not enough stock for ${displayName}. Only ${stock} left.` +
                (stock === 0 ? " Please remove it from your cart." : ""),
            )
          }

          // Low-stock watch (per-product threshold, default 5).
          const remaining = stock - item.quantity
          if (crossedThreshold(stock, remaining, normalizeLowStockThreshold(data.lowStockThreshold))) {
            stockAlerts.push({
              vendorId: String(data.shopId ?? "unknown"),
              productName: displayName,
              remaining: Math.max(0, remaining),
            })
          }

          // ---- Decrement stock atomically with order creation ----
          tx.update(snap.ref, {
            stock: FieldValue.increment(-item.quantity),
            updatedAt: FieldValue.serverTimestamp(),
          })
        }

        // Authoritative server values — client-sent name/price are discarded
        const line: OrderLine = {
          id: item.id,
          name: lineName,
          price: linePrice,
          quantity: item.quantity,
          ...(item.prescription ? { prescription: item.prescription } : {}),
        }

        const shopId = String(data.shopId ?? "unknown")
        const list = linesByShop.get(shopId) ?? []
        list.push(line)
        linesByShop.set(shopId, list)
      }

      // ---- Static catalog products (platform-operated) ----
      if (staticLines.length > 0) {
        const staticList: OrderLine[] = staticLines.map((item) => {
          const product = staticProductById(item.id)!
          return {
            id: item.id,
            name: product.key,
            price: product.price,
            quantity: item.quantity,
            ...(item.prescription ? { prescription: item.prescription } : {}),
          }
        })
        linesByShop.set(STATIC_SHOP_ID, staticList)
      }

      // ---- Discount coupon (single validation inside the transaction) ----
      // The discount is vendor-funded: each shop order records its
      // proportional share and the ledger works on the post-discount total
      // the customer actually pays.
      let discountShares: number[] = []
      const orderTotalsPre = [...linesByShop.values()].map((lines) =>
        lines.reduce((sum, l) => sum + l.price * l.quantity, 0),
      )
      const cartSubtotal = orderTotalsPre.reduce((s, t) => s + t, 0)
      if (couponCode) {
        const code = normalizeCouponCode(couponCode)
        const couponSnap = await tx.get(db.doc(`coupons/${code}`))
        const raw = couponSnap.data() as (Omit<CouponDoc, "expiresAtMs"> & { expiresAt?: { seconds: number } }) | undefined
        if (!raw) {
          throw businessError(400, "This discount code is not valid.")
        }
        const coupon: CouponDoc = {
          ...raw,
          code,
          expiresAtMs: raw.expiresAt && typeof raw.expiresAt.seconds === "number"
            ? raw.expiresAt.seconds * 1000
            : undefined,
        }
        const result = validateCoupon(coupon, cartSubtotal, now)
        if (!result.ok) {
          const messages: Record<string, string> = {
            invalid: "This discount code is not valid.",
            inactive: "This discount code is disabled.",
            expired: "This discount code has expired.",
            min_subtotal: `Minimum subtotal of ${coupon.minSubtotal?.toFixed(2)} JOD required for this code.`,
            usage_limit: "This discount code has reached its usage limit.",
            empty_cart: "Your cart is empty.",
          }
          throw businessError(400, messages[result.reason] ?? "This discount code is not valid.")
        }
        discountShares = splitDiscountByOrders(result.discount, orderTotalsPre)
        // Burn one usage atomically with the orders.
        tx.update(db.doc(`coupons/${code}`), {
          usedCount: FieldValue.increment(1),
          updatedAt: FieldValue.serverTimestamp(),
        })
      }

      // ---- Delivery shipping zone (defaults when no admin doc exists) ----
      const zoneSnap = await tx.get(db.doc(`shipping_zones/${governorate}`))
      const zone = resolveZone(zoneSnap.data(), governorate)

      // ---- Create one order document per shop (+ vendor ledger entries) ----
      const orders: ShopOrder[] = []
      let shareIndex = 0
      for (const [shopId, lines] of linesByShop) {
        const subtotal = lines.reduce((sum, l) => sum + l.price * l.quantity, 0)
        const discount = discountShares[shareIndex] ?? 0
        shareIndex += 1
        // Shipping is charged per shop order (each vendor ships its own
        // parcel) and passes through to the vendor without commission.
        const shippingFee = shippingFeeForZone(zone, Math.max(0, subtotal - discount))
        const total = Math.max(
          0,
          Math.round((subtotal - discount + shippingFee + Number.EPSILON) * 100) / 100,
        )
        const orderRef = db.collection("orders").doc()
        tx.set(orderRef, {
          cartGroupId,
          shopId,
          buyerId: buyerIdSafe,
          buyerName: formData.name,
          buyerPhone: formData.phone,
          buyerAddress: formData.address,
          buyerEmail: buyerEmail ?? "",
          governorate,
          items: lines,
          subtotal,
          discount,
          shippingFee,
          total,
          couponCode: couponCode ? normalizeCouponCode(couponCode) : "",
          status: paymentMethod === "card" ? "pending_payment" : "pending",
          paymentMethod,
          paymentStatus: paymentMethod === "card" ? "awaiting_payment" : "cod",
          tracking: [
            {
              status: paymentMethod === "card" ? "pending_payment" : "pending",
              at: FieldValue.serverTimestamp(),
            },
          ],
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        })
        orders.push({ shopId, items: lines, total, orderId: orderRef.id })

        // ---- Vendor money flow (skip the platform's own shop) ----
        // COD commission is owed as soon as the order exists. Card-sale
        // entries are written by the payment webhook once the charge is
        // captured — an abandoned card payment must never credit a vendor.
        // Commission applies to the goods subtotal only; the shipping fee
        // passes through to the shipping vendor untouched.
        if (shopId !== STATIC_SHOP_ID && paymentMethod === "cod") {
          const commissionRate = commissionByShop.get(shopId) ?? defaultCommission
          const { entries } = entriesForOrder({ total: Math.max(0, subtotal - discount) }, commissionRate, "cod")
          for (const entry of entries) {
            tx.set(db.collection("ledger_entries").doc(), {
              ...entry,
              vendorId: shopId,
              orderId: orderRef.id,
              cartGroupId,
              createdAt: FieldValue.serverTimestamp(),
            })
          }
        }
      }

      // ---- Single-use OTP token: burn it so it cannot place two orders ----
      if (paymentMethod === "cod" && otpToken) {
        tx.set(
          db.doc(`otp_verifications/${normalizePhone(formData.phone)}`),
          {
            tokenUsed: true,
            tokenHash: hashOtpToken(otpSecret(), otpToken),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        )
      }

      return orders
    })

    // ---- Card payment: create the gateway charge and payment record ----
    if (paymentMethod === "card" && gateway) {
      const totalAmount = shopOrders.reduce((sum, o) => sum + o.total, 0)
      const base = siteUrl(req)
      try {
        const charge = await gateway.createCharge({
          reference: cartGroupId,
          amount: totalAmount,
          currency: PAYMENT_CURRENCY,
          customer: {
            name: formData.name,
            email: buyerEmail || undefined,
            phone: formData.phone,
          },
          redirectUrl: `${base}/payment/result?cart=${encodeURIComponent(cartGroupId)}`,
          postUrl: `${base}/api/payments/webhook`,
          language: lang,
        })

        await db.doc(`payments/${cartGroupId}`).set({
          cartGroupId,
          provider: gateway.id,
          chargeId: charge.chargeId,
          amount: totalAmount,
          currency: PAYMENT_CURRENCY,
          status: "initiated",
          buyerId: buyerIdSafe,
          buyerEmail: buyerEmail ?? "",
          refundedAmount: 0,
          // Low-stock alerts fire when the charge is captured (see lib/payments/confirm.ts).
          ...(stockAlerts.length > 0 ? { stockAlerts } : {}),
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        })

        return NextResponse.json({ success: true, cartGroupId, paymentUrl: charge.paymentUrl })
      } catch (error) {
        // Payment setup failed — roll the whole cart back so no stock is held.
        console.error("[checkout] Charge creation failed, rolling back:", error)
        await rollbackCart(db, cartGroupId, shopOrders)
        return NextResponse.json(
          {
            success: false,
            error: "We could not start the payment. No money was taken — please try again.",
          },
          { status: 502 },
        )
      }
    }

    // ---- COD notifications (never block or fail the order) ----
    const totalAmount = shopOrders.reduce((sum, o) => sum + o.total, 0)
    await sendCheckoutEmails({
      buyerEmail,
      buyerName: formData.name,
      buyerAddress: formData.address,
      cartGroupId,
      shopOrders,
      totalAmount,
      paymentMethod: "cod",
      lookupVendorEmail: async (shopId) => {
        try {
          const snap = await db.doc(`users/${shopId}`).get()
          const email = snap.data()?.email
          return typeof email === "string" ? email : null
        } catch {
          return null
        }
      },
    })

    // ---- In-app notifications (best effort) ----
    // Vendors are notified of every new order; the buyer is notified only
    // when they have a real account (guests cannot read notifications).
    await writeNotifications(db, [
      ...shopOrders
        .filter((order) => order.shopId !== STATIC_SHOP_ID)
        .map((order) =>
          buildNewOrderNotification({
            vendorId: order.shopId,
            orderId: order.orderId,
            itemCount: order.items.length,
            total: order.total,
          }),
        ),
      ...(isNotifiableUser(buyerIdSafe)
        ? shopOrders.map((order) =>
            buildOrderPlacedNotification({
              buyerId: buyerIdSafe,
              orderId: order.orderId,
              itemCount: order.items.length,
              total: order.total,
            }),
          )
        : []),
      // Low-stock alerts for COD orders (card orders alert on capture).
      ...stockAlerts.map((alert) =>
        buildLowStockNotification({
          vendorId: alert.vendorId,
          productName: alert.productName,
          remaining: alert.remaining,
        }),
      ),
    ])

    return NextResponse.json({ success: true, cartGroupId })
  } catch (error) {
    const statusCode =
      typeof error === "object" && error !== null && "statusCode" in error
        ? Number((error as { statusCode: number }).statusCode)
        : 500
    const message =
      error instanceof Error ? error.message : "Checkout failed. Please try again."

    // Only surface expected business errors (stock/availability); log the rest
    if (statusCode === 500) {
      console.error("[checkout] Error during checkout:", error)
      return NextResponse.json(
        { success: false, error: "Checkout failed. Please try again." },
        { status: 500 },
      )
    }

    return NextResponse.json({ success: false, error: message }, { status: statusCode })
  }
}

// ---------------------------------------------------------------------------
// Rollback (restore stock + cancel orders) — used when charge creation fails
// ---------------------------------------------------------------------------

async function rollbackCart(db: Firestore, cartGroupId: string, shopOrders: ShopOrder[]) {
  try {
    await db.runTransaction(async (tx) => {
      for (const order of shopOrders) {
        if (order.shopId === STATIC_SHOP_ID) continue
        for (const line of order.items) {
          tx.update(db.doc(`products/${line.id}`), {
            stock: FieldValue.increment(line.quantity),
            updatedAt: FieldValue.serverTimestamp(),
          })
        }
        tx.update(db.doc(`orders/${order.orderId}`), {
          status: "cancelled",
          paymentStatus: "failed",
          updatedAt: FieldValue.serverTimestamp(),
        })
      }
    })
  } catch (error) {
    console.error("[checkout] Rollback failed for", cartGroupId, error)
  }
}

// ---------------------------------------------------------------------------
// Email notifications (all interpolated values are HTML-escaped)
// ---------------------------------------------------------------------------

async function sendCheckoutEmails(opts: {
  buyerEmail?: string
  buyerName: string
  buyerAddress: string
  cartGroupId: string
  shopOrders: ShopOrder[]
  totalAmount: number
  paymentMethod: "cod" | "card"
  lookupVendorEmail: (shopId: string) => Promise<string | null>
}) {
  const { buyerEmail, buyerName, buyerAddress, cartGroupId, shopOrders, totalAmount, paymentMethod, lookupVendorEmail } =
    opts

  // Always log a server-side audit trail
  console.info(
    `[checkout] Order ${cartGroupId} placed (${paymentMethod}): ${shopOrders.length} shop order(s), total ${formatMoney(totalAmount)}. Shops: ${shopOrders
      .map((o) => o.shopId)
      .join(", ")}`,
  )

  if (buyerEmail) {
    const result = await sendEmail({
      to: buyerEmail,
      subject: "Your NazaratJO Order Receipt",
      html: buyerOrderEmail({
        buyerName,
        cartGroupId,
        totalAmount,
        address: buyerAddress,
        paymentMethod,
      }),
    })
    if (!result.ok) console.error("[checkout] Buyer email failed:", result.error)
  }

  await Promise.all(
    shopOrders
      .filter((o) => o.shopId !== STATIC_SHOP_ID)
      .map(async (order) => {
        try {
          const vendorEmail = await lookupVendorEmail(order.shopId)
          if (!vendorEmail) return
          const result = await sendEmail({
            to: vendorEmail,
            subject: `New Order Received - ${cartGroupId}`,
            html: vendorOrderEmail({
              buyerName,
              cartGroupId,
              total: order.total,
              itemCount: order.items.length,
              paymentMethod,
            }),
          })
          if (!result.ok) console.error(`[checkout] Vendor email failed (${order.shopId}):`, result.error)
        } catch (err) {
          console.error(`[checkout] Failed to notify vendor ${order.shopId}:`, err)
        }
      }),
  )
}
