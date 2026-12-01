"use client"

import { useEffect, useState, useRef } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { auth, db, storage } from "@/lib/firebase"
import { isAdminUser } from "@/lib/auth-service"
import { onAuthStateChanged, signOut } from "firebase/auth"
import {
  collection,
  query,
  where,
  getDocs,
  addDoc,
  setDoc,
  serverTimestamp,
  doc,
  getDoc,
  updateDoc,
  orderBy,
  limit,
  arrayUnion,
} from "firebase/firestore"
import { ref, uploadBytes, getDownloadURL } from "firebase/storage"
import {
  Store,
  Plus,
  LogOut,
  Package,
  Image as ImageIcon,
  ShoppingCart,
  CheckCircle,
  Clock,
  Upload,
  Trash2,
  AlertTriangle,
  XCircle,
  FileText,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { VendorReturnsTab } from "@/components/vendor/returns-tab"
import { VendorEarningsTab } from "@/components/vendor/earnings-tab"
import { buildShopSlug, disambiguateSlug, SHOP_ABOUT_MAX } from "@/lib/shops"
import { prescriptionRows, type PrescriptionInput } from "@/lib/prescription"
import { buildOrderStatusNotification, isNotifiableUser } from "@/lib/notifications"
import { stockState, normalizeLowStockThreshold, DEFAULT_LOW_STOCK_THRESHOLD } from "@/lib/stock"

interface Product {
  id: string
  name: string
  price: number
  category: string
  stock: number
  imageUrl?: string
  variants?: unknown[]
  /** Can be fitted with prescription lenses. */
  prescription?: boolean
  /** Low-stock alert threshold (default 5). */
  lowStockThreshold?: number
}

type VariantDraft = {
  labelAr: string
  labelEn: string
  priceDelta: string
  stock: string
  colorHex: string
}

interface Order {
  id: string
  cartGroupId: string
  shopId: string
  buyerId?: string
  buyerName: string
  buyerPhone: string
  buyerAddress: string
  total: number
  status: string
  items: {
    id: string
    name: string
    price: number
    quantity: number
    prescription?: PrescriptionInput
  }[]
  createdAt: { seconds: number; nanoseconds: number } | null
}

/** Canonical order statuses (keep in sync with firestore.rules). */
const ORDER_STATUSES = ["pending", "confirmed", "delivered", "cancelled"] as const

const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"]

const inputClass =
  "w-full rounded-lg border border-border bg-background px-4 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"

/** Stock state of one product row (threshold-aware). */
function productState(p: { stock: number; lowStockThreshold?: number }) {
  return stockState(p.stock, normalizeLowStockThreshold(p.lowStockThreshold))
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case "delivered":
      return "bg-green-50 text-green-700 ring-green-600/20"
    case "confirmed":
      return "bg-blue-50 text-blue-700 ring-blue-600/20"
    case "cancelled":
      return "bg-red-50 text-red-700 ring-red-600/20"
    default:
      return "bg-yellow-50 text-yellow-800 ring-yellow-600/20"
  }
}

export default function VendorDashboard() {
  const router = useRouter()
  const [userLoading, setUserLoading] = useState(true)
  const [shopName, setShopName] = useState("Your Shop")
  const [city, setCity] = useState("")
  // "shop" = retail optics shop, "wholesaler" = bulk supplier. Both share
  // this dashboard; the badge and intro copy adapt to the account type.
  const [vendorRole, setVendorRole] = useState<"shop" | "wholesaler">("shop")
  const [suspended, setSuspended] = useState(false)

  // Public storefront profile (shops/{uid}) — about text, WhatsApp number
  // and the human-readable slug for /shop/<slug> links.
  const [storefrontAbout, setStorefrontAbout] = useState("")
  const [storefrontWhatsapp, setStorefrontWhatsapp] = useState("")
  const [storefrontSlug, setStorefrontSlug] = useState("")
  const [savingStorefront, setSavingStorefront] = useState(false)

  const [products, setProducts] = useState<Product[]>([])
  const [orders, setOrders] = useState<Order[]>([])
  const [selectedOrders, setSelectedOrders] = useState<string[]>([])
  const [activeTab, setActiveTab] = useState<"products" | "orders" | "returns" | "earnings" | "settings" | "storefront">("products")
  const [loading, setLoading] = useState(true)
  const [loadingOrders, setLoadingOrders] = useState(false)
  const [isAdding, setIsAdding] = useState(false)
  const [imageFile, setImageFile] = useState<File | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [newProduct, setNewProduct] = useState({
    name: "",
    price: "",
    category: "eyewear",
    stock: "",
    imageUrl: "",
    prescription: false,
    lowStockThreshold: "",
  })

  // Optional variant drafts (colors/sizes). When present, variant stock and
  // price deltas are authoritative for checkout.
  const [variantDrafts, setVariantDrafts] = useState<VariantDraft[]>([])

  // Stock health at a glance (threshold-aware, derived from the product list).
  const lowStockCount = products.filter((p) => productState(p) === "low").length
  const outOfStockCount = products.filter((p) => productState(p) === "out").length

  const fetchProducts = async (uid: string) => {
    try {
      const q = query(collection(db, "products"), where("shopId", "==", uid))
      const querySnapshot = await getDocs(q)
      const fetchedProducts: Product[] = []
      querySnapshot.forEach((doc) => {
        fetchedProducts.push({ id: doc.id, ...(doc.data() as Omit<Product, "id">) })
      })
      setProducts(fetchedProducts)
    } catch (error) {
      console.error("Error fetching products:", error)
      toast.error("Failed to load your products. Refresh the page to retry.")
    } finally {
      setLoading(false)
    }
  }

  const fetchStorefront = async (uid: string) => {
    try {
      const snap = await getDoc(doc(db, "shops", uid))
      if (snap.exists()) {
        const data = snap.data()
        setStorefrontAbout(typeof data.about === "string" ? data.about : "")
        setStorefrontWhatsapp(typeof data.whatsapp === "string" ? data.whatsapp : "")
        setStorefrontSlug(typeof data.slug === "string" ? data.slug : "")
      }
    } catch (error) {
      console.error("Error fetching storefront:", error)
    }
  }

  const fetchOrders = async (uid: string) => {
    setLoadingOrders(true)
    try {
      const q = query(
        collection(db, "orders"),
        where("shopId", "==", uid),
        orderBy("createdAt", "desc"),
      )
      const querySnapshot = await getDocs(q)
      const fetchedOrders: Order[] = []
      querySnapshot.forEach((doc) => {
        fetchedOrders.push({ id: doc.id, ...(doc.data() as Omit<Order, "id">) })
      })
      setOrders(fetchedOrders)
    } catch (error) {
      console.error("Error fetching orders:", error)
      // Most common cause: missing composite index (see firestore.indexes.json)
      toast.error(
        "Failed to load orders. If this persists, deploy the Firestore indexes (see README).",
      )
    } finally {
      setLoadingOrders(false)
    }
  }

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.push("/vendor/login")
        return
      }
      try {
        const [userDoc, admin] = await Promise.all([
          getDoc(doc(db, "users", user.uid)),
          isAdminUser(user.uid).catch(() => false),
        ])
        const data = userDoc.exists() ? userDoc.data() : null
        const role = data?.role
        if (role === "shop" || role === "wholesaler") {
          setVendorRole(role)
          setShopName(data?.shopName || "Your Shop")
          setCity(data?.city || "")
          setSuspended(data?.status === "suspended")
          fetchProducts(user.uid)
          fetchOrders(user.uid)
          fetchStorefront(user.uid)
          setUserLoading(false)
        } else if (admin) {
          // Admins who are not vendors belong in the admin console.
          router.push("/admin/dashboard")
        } else {
          // Customers (or profile-less accounts) have no vendor tooling —
          // send them to open a shop rather than looping through login.
          router.push("/vendor/register")
        }
      } catch (error) {
        console.error("[vendor-dashboard] access check failed:", error)
        toast.error("Could not verify your account. Please sign in again.")
        router.push("/vendor/login")
      }
    })
    return () => unsubscribe()
  }, [router])

  const updateOrderStatus = async (orderId: string, newStatus: string) => {
    const previous = orders
    try {
      await updateDoc(doc(db, "orders", orderId), {
        status: newStatus,
        // Append a tracking event the buyer can follow (same as the admin
        // dashboard — without it vendor changes never appear in the timeline).
        tracking: arrayUnion({ status: newStatus, at: serverTimestamp() }),
        updatedAt: serverTimestamp(),
      })
      // Best-effort in-app notification to the buyer (rules verify this
      // shop owns the order; guest buyers are skipped).
      const order = orders.find((o) => o.id === orderId)
      if (order && isNotifiableUser(order.buyerId) && auth.currentUser) {
        void addDoc(collection(db, "notifications"), {
          ...buildOrderStatusNotification({
            buyerId: order.buyerId!,
            orderId: order.id,
            status: newStatus,
            senderId: auth.currentUser.uid,
          }),
          createdAt: serverTimestamp(),
        }).catch((error) => console.error("Failed to notify the buyer:", error))
      }
      setOrders(orders.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o)))
      toast.success(`Order marked as ${newStatus}.`)
    } catch (error) {
      console.error("Error updating order status:", error)
      setOrders(previous)
      toast.error("Failed to update status.")
    }
  }

  const updateBulkOrderStatus = async (newStatus: string) => {
    if (selectedOrders.length === 0) return
    const previous = orders
    try {
      const promises = selectedOrders.map((id) =>
        updateDoc(doc(db, "orders", id), {
          status: newStatus,
          tracking: arrayUnion({ status: newStatus, at: serverTimestamp() }),
          updatedAt: serverTimestamp(),
        }),
      )
      await Promise.all(promises)
      selectedOrders.forEach((id) => {
        const order = orders.find((o) => o.id === id)
        if (order && isNotifiableUser(order.buyerId) && auth.currentUser) {
          void addDoc(collection(db, "notifications"), {
            ...buildOrderStatusNotification({
              buyerId: order.buyerId!,
              orderId: order.id,
              status: newStatus,
              senderId: auth.currentUser.uid,
            }),
            createdAt: serverTimestamp(),
          }).catch((error) => console.error("Failed to notify the buyer:", error))
        }
      })
      setOrders(
        orders.map((o) => (selectedOrders.includes(o.id) ? { ...o, status: newStatus } : o)),
      )
      setSelectedOrders([])
      toast.success(`${selectedOrders.length} order(s) marked as ${newStatus}.`)
    } catch (error) {
      console.error("Error updating bulk order status:", error)
      setOrders(previous)
      toast.error("Failed to update status for some orders.")
    }
  }

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!auth.currentUser) return
    try {
      await updateDoc(doc(db, "users", auth.currentUser.uid), {
        shopName: shopName.trim(),
        city: city.trim(),
        updatedAt: serverTimestamp(),
      })
      toast.success("Shop settings saved successfully.")
    } catch (error) {
      console.error("Error saving settings:", error)
      toast.error("Failed to save settings.")
    }
  }

  const validateImage = (file: File): string | null => {
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      return "Unsupported image type. Use JPEG, PNG or WebP."
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return "Image is too large. Maximum size is 5 MB."
    }
    return null
  }

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isAdding) return

    const name = newProduct.name.trim()
    const priceNum = parseFloat(newProduct.price)
    const stockNum = parseInt(newProduct.stock, 10)

    // Client-side validation mirroring the Firestore rules
    if (name.length < 2) {
      toast.error("Product name is too short.")
      return
    }
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      toast.error("Enter a valid price greater than zero.")
      return
    }
    if (!Number.isInteger(stockNum) || stockNum < 0) {
      toast.error("Stock must be a whole number of 0 or more.")
      return
    }
    if (newProduct.imageUrl && !/^https:\/\/.+/.test(newProduct.imageUrl.trim())) {
      toast.error("Image URL must be a valid https:// link.")
      return
    }

    // ---- Variants (optional) ----
    const variants = variantDrafts
      .map((d, i) => ({
        id: `v${i + 1}_${Date.now().toString(36)}`,
        labelAr: d.labelAr.trim(),
        labelEn: d.labelEn.trim(),
        priceDelta: d.priceDelta.trim() === "" ? 0 : Math.round(parseFloat(d.priceDelta) * 100) / 100,
        stock: parseInt(d.stock || "0", 10),
        ...(d.colorHex.trim() ? { colorHex: d.colorHex.trim() } : {}),
      }))
      .filter(
        (v) =>
          (v.labelAr || v.labelEn) &&
          Number.isFinite(v.priceDelta) &&
          Math.abs(v.priceDelta) <= 10000 &&
          Number.isInteger(v.stock) &&
          v.stock >= 0,
      )
      .slice(0, 20)
    if (variantDrafts.length > 0 && variants.length === 0) {
      toast.error("Add at least one complete variant (a label and stock) or remove them.")
      return
    }
    const totalVariantStock = variants.reduce((sum, v) => sum + v.stock, 0)

    // Low-stock threshold (optional; empty = platform default of 5).
    const thresholdNum = newProduct.lowStockThreshold.trim() === ""
      ? DEFAULT_LOW_STOCK_THRESHOLD
      : parseInt(newProduct.lowStockThreshold, 10)
    if (!Number.isInteger(thresholdNum) || thresholdNum < 0 || thresholdNum > 1000) {
      toast.error("Low-stock threshold must be a whole number between 0 and 1000.")
      return
    }

    setIsAdding(true)
    try {
      let uploadedUrl = newProduct.imageUrl.trim()

      if (imageFile) {
        const uid = auth.currentUser?.uid
        if (!uid) throw new Error("Not signed in")
        // Path matches storage.rules: products/{uid}/...
        const safeName = imageFile.name.replace(/[^a-zA-Z0-9._-]/g, "_")
        const fileRef = ref(storage, `products/${uid}/${Date.now()}_${safeName}`)
        await uploadBytes(fileRef, imageFile)
        uploadedUrl = await getDownloadURL(fileRef)
      }

      const payload = {
        shopId: auth.currentUser?.uid || "",
        shopName: shopName.trim(),
        city: city.trim(),
        name,
        price: priceNum,
        category: newProduct.category,
        // For variant products the aggregate stock mirrors the variant total.
        stock: variants.length > 0 ? totalVariantStock : stockNum,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        ...(uploadedUrl && { imageUrl: uploadedUrl }),
        ...(variants.length > 0 && { variants }),
        // Prescription-enabled products collect lens details at checkout.
        ...(newProduct.prescription && { prescription: true }),
        // Low-stock alert threshold used by checkout + the storefront.
        lowStockThreshold: thresholdNum,
      }

      const docRef = await addDoc(collection(db, "products"), payload)
      setProducts([
        { id: docRef.id, name, price: priceNum, category: newProduct.category, stock: variants.length > 0 ? totalVariantStock : stockNum, imageUrl: uploadedUrl || undefined, lowStockThreshold: thresholdNum },
        ...products,
      ])
      setNewProduct({ name: "", price: "", category: "eyewear", stock: "", imageUrl: "", prescription: false, lowStockThreshold: "" })
      setVariantDrafts([])
      setImageFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ""
      toast.success("Product listed successfully.")
    } catch (error) {
      console.error("Error adding product:", error)
      toast.error("Failed to add product. Check your connection and try again.")
    } finally {
      setIsAdding(false)
    }
  }

  /** Save the public storefront profile (shops/{uid}). */
  const handleSaveStorefront = async (e: React.FormEvent) => {
    e.preventDefault()
    const uid = auth.currentUser?.uid
    if (!uid || savingStorefront) return

    const about = storefrontAbout.trim().slice(0, SHOP_ABOUT_MAX)
    const whatsapp = storefrontWhatsapp.trim()

    if (about.length > 0 && about.length < 10) {
      toast.error("About text is too short — write at least 10 characters or leave it empty.")
      return
    }
    if (whatsapp && !/^[+\d][\d\s()-]{6,19}$/.test(whatsapp)) {
      toast.error("Enter a valid WhatsApp number (e.g. +962790000000).")
      return
    }

    setSavingStorefront(true)
    try {
      // Resolve the slug: prefer the slugified shop name, avoid collisions
      // with other shops by suffixing a uid fragment when taken.
      let slug = storefrontSlug || buildShopSlug(shopName, uid)
      if (slug !== storefrontSlug) {
        const taken = await getDocs(
          query(collection(db, "shops"), where("slug", "==", slug), limit(1)),
        )
        const clash = taken.docs.find((d) => d.id !== uid)
        if (clash) slug = disambiguateSlug(slug, uid)
      }

      const payload = {
        slug,
        name: shopName.trim(),
        city: city.trim(),
        ...(about ? { about } : {}),
        ...(whatsapp ? { whatsapp } : {}),
        updatedAt: serverTimestamp(),
      }

      const shopDoc = doc(db, "shops", uid)
      const existing = await getDoc(shopDoc)
      if (existing.exists()) {
        await updateDoc(shopDoc, payload)
      } else {
        await setDoc(shopDoc, { ...payload, createdAt: serverTimestamp() })
      }
      setStorefrontSlug(slug)
      toast.success("Storefront updated — it is live at /shop/" + slug)
    } catch (error) {
      console.error("Error saving storefront:", error)
      toast.error("Failed to save the storefront.")
    } finally {
      setSavingStorefront(false)
    }
  }

  const handleLogout = async () => {
    await signOut(auth)
    router.push("/")
  }

  if (userLoading)
    return (
      <div className="min-h-screen flex items-center justify-center" role="status">
        Loading...
      </div>
    )

  return (
    <div className="min-h-screen bg-muted/30">
      <header className="bg-background border-b border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Store className="size-6 text-primary" />
            <h1 className="font-semibold text-lg">{shopName} Dashboard</h1>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                vendorRole === "wholesaler"
                  ? "bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-600/20"
                  : "bg-primary/10 text-primary"
              }`}
              title={
                vendorRole === "wholesaler"
                  ? "Wholesale account — supplies bulk stock to optics shops"
                  : "Retail optics shop account"
              }
            >
              {vendorRole === "wholesaler" ? "Wholesale" : "Shop"}
            </span>
          </div>
          <Button variant="ghost" size="sm" onClick={handleLogout}>
            <LogOut className="size-4 mr-2" />
            Log Out
          </Button>
        </div>
      </header>

      {suspended && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 text-sm font-medium">
            This account is suspended by the platform admin. Contact support — new activity may be
            rejected.
          </div>
        </div>
      )}

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex items-center gap-4 border-b border-border mb-8" role="tablist">
          <button
            role="tab"
            aria-selected={activeTab === "products"}
            onClick={() => setActiveTab("products")}
            className={`px-4 py-2 font-medium text-sm border-b-2 transition-colors ${
              activeTab === "products"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground hover:border-border"
            }`}
          >
            Products
          </button>
          <button
            role="tab"
            aria-selected={activeTab === "orders"}
            onClick={() => setActiveTab("orders")}
            className={`px-4 py-2 font-medium text-sm border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === "orders"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground hover:border-border"
            }`}
          >
            Orders
            {orders.length > 0 && (
              <span className="bg-primary/10 text-primary px-2 py-0.5 rounded-full text-xs">
                {orders.length}
              </span>
            )}
          </button>
          <button
            role="tab"
            aria-selected={activeTab === "returns"}
            onClick={() => setActiveTab("returns")}
            className={`px-4 py-2 font-medium text-sm border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === "returns"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground hover:border-border"
            }`}
          >
            Returns
          </button>
          <button
            role="tab"
            aria-selected={activeTab === "earnings"}
            onClick={() => setActiveTab("earnings")}
            className={`px-4 py-2 font-medium text-sm border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === "earnings"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground hover:border-border"
            }`}
          >
            Earnings
          </button>
          <button
            role="tab"
            aria-selected={activeTab === "settings"}
            onClick={() => setActiveTab("settings")}
            className={`px-4 py-2 font-medium text-sm border-b-2 transition-colors ${
              activeTab === "settings"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground hover:border-border"
            }`}
          >
            Settings
          </button>
          <button
            role="tab"
            aria-selected={activeTab === "storefront"}
            onClick={() => setActiveTab("storefront")}
            className={`px-4 py-2 font-medium text-sm border-b-2 transition-colors ${
              activeTab === "storefront"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground hover:border-border"
            }`}
          >
            Storefront
          </button>
        </div>

        {activeTab === "returns" && <VendorReturnsTab />}

        {activeTab === "earnings" && <VendorEarningsTab />}

        {activeTab === "settings" && (
          <div className="max-w-md mx-auto bg-background rounded-2xl border border-border shadow-sm p-6">
            <h2 className="text-xl font-bold mb-6">Shop Settings</h2>
            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div>
                <label htmlFor="shop-name" className="text-sm font-medium mb-1 block">
                  Shop Name
                </label>
                <input
                  id="shop-name"
                  required
                  minLength={2}
                  type="text"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="shop-city" className="text-sm font-medium mb-1 block">
                  City / Location
                </label>
                <input
                  id="shop-city"
                  required
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className={inputClass}
                />
              </div>
              <Button type="submit" className="w-full">
                Save Settings
              </Button>
            </form>
          </div>
        )}

        {activeTab === "storefront" && (
          <div className="max-w-md mx-auto bg-background rounded-2xl border border-border shadow-sm p-6">
            <h2 className="text-xl font-bold mb-2">Public Storefront</h2>
            <p className="text-sm text-muted-foreground mb-6">
              Your storefront page lists all your products publicly — share its link with
              customers. It updates automatically with this shop name and city.
            </p>
            <form onSubmit={handleSaveStorefront} className="space-y-4">
              <div>
                <label htmlFor="storefront-slug" className="text-sm font-medium mb-1 block">
                  Storefront link
                </label>
                <input
                  id="storefront-slug"
                  readOnly
                  dir="ltr"
                  value={`/shop/${storefrontSlug || buildShopSlug(shopName, auth.currentUser?.uid ?? "")}`}
                  className={`${inputClass} font-mono text-xs bg-muted/50`}
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  The link slug is derived from your shop name. Save once to publish it.
                </p>
              </div>
              <div>
                <label htmlFor="storefront-about" className="text-sm font-medium mb-1 block">
                  About your shop (Arabic or English)
                </label>
                <textarea
                  id="storefront-about"
                  rows={4}
                  maxLength={SHOP_ABOUT_MAX}
                  value={storefrontAbout}
                  onChange={(e) => setStorefrontAbout(e.target.value)}
                  placeholder="e.g. Trusted opticians in Amman since 1998 — brands, prescription lenses and same-day fitting."
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="storefront-whatsapp" className="text-sm font-medium mb-1 block">
                  WhatsApp number (optional)
                </label>
                <input
                  id="storefront-whatsapp"
                  type="tel"
                  dir="ltr"
                  value={storefrontWhatsapp}
                  onChange={(e) => setStorefrontWhatsapp(e.target.value)}
                  placeholder="+962790000000"
                  className={inputClass}
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  Shown as a “Chat on WhatsApp” button on your storefront.
                </p>
              </div>
              <Button type="submit" className="w-full" disabled={savingStorefront}>
                {savingStorefront ? "Saving..." : "Publish Storefront"}
              </Button>
            </form>
          </div>
        )}

        {activeTab === "products" && (
          <div className="grid lg:grid-cols-3 gap-8">
            <div className="lg:col-span-1">
              <div className="bg-background p-6 rounded-2xl border border-border shadow-sm">
                <h2 className="text-lg font-semibold flex items-center gap-2 mb-4">
                  <Plus className="size-5 text-primary" />
                  Add New Product
                </h2>
                <form onSubmit={handleAddProduct} className="space-y-4">
                  <div>
                    <label htmlFor="np-name" className="text-sm font-medium mb-1 block">
                      Product Name
                    </label>
                    <input
                      id="np-name"
                      required
                      minLength={2}
                      type="text"
                      value={newProduct.name}
                      onChange={(e) => setNewProduct({ ...newProduct, name: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="np-price" className="text-sm font-medium mb-1 block">
                        Price (JOD)
                      </label>
                      <input
                        id="np-price"
                        required
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={newProduct.price}
                        onChange={(e) => setNewProduct({ ...newProduct, price: e.target.value })}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label htmlFor="np-stock" className="text-sm font-medium mb-1 block">
                        Stock
                      </label>
                      <input
                        id="np-stock"
                        required
                        type="number"
                        min="0"
                        step="1"
                        value={newProduct.stock}
                        onChange={(e) => setNewProduct({ ...newProduct, stock: e.target.value })}
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="np-threshold" className="text-sm font-medium mb-1 block">
                      Low-stock alert threshold
                    </label>
                    <input
                      id="np-threshold"
                      type="number"
                      min="0"
                      max="1000"
                      step="1"
                      placeholder="5"
                      value={newProduct.lowStockThreshold}
                      onChange={(e) =>
                        setNewProduct({ ...newProduct, lowStockThreshold: e.target.value })
                      }
                      className={inputClass}
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      You get an in-app alert when stock falls to this level. Leave empty for the
                      default (5); use 0 to disable.
                    </p>
                  </div>
                  <div>
                    <label htmlFor="np-category" className="text-sm font-medium mb-1 block">
                      Category
                    </label>
                    <select
                      id="np-category"
                      value={newProduct.category}
                      onChange={(e) => setNewProduct({ ...newProduct, category: e.target.value })}
                      className={inputClass}
                    >
                      <option value="eyewear">Eyewear</option>
                      <option value="sunglasses">Sunglasses</option>
                      <option value="lenses">Lenses</option>
                      <option value="accessories">Accessories</option>
                    </select>
                  </div>

                  {/* Prescription availability */}
                  <div className="flex items-start gap-3 rounded-lg border border-border p-3">
                    <input
                      id="np-prescription"
                      type="checkbox"
                      checked={newProduct.prescription}
                      onChange={(e) =>
                        setNewProduct({ ...newProduct, prescription: e.target.checked })
                      }
                      className="mt-0.5 size-4 rounded border-gray-300 text-primary focus:ring-primary"
                    />
                    <label htmlFor="np-prescription" className="text-sm cursor-pointer">
                      <span className="font-medium">Available with prescription lenses</span>
                      <span className="block text-xs text-muted-foreground">
                        Customers enter their prescription (or ask you to contact them) at
                        checkout — the lens values are attached to the order line.
                      </span>
                    </label>
                  </div>

                  {/* Variants (optional) */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-sm font-medium">Variants (colors / sizes)</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={variantDrafts.length >= 20}
                        onClick={() =>
                          setVariantDrafts([
                            ...variantDrafts,
                            { labelAr: "", labelEn: "", priceDelta: "", stock: "", colorHex: "" },
                          ])
                        }
                      >
                        <Plus className="size-3.5" />
                        Add
                      </Button>
                    </div>
                    {variantDrafts.map((draft, index) => (
                      <div key={index} className="rounded-lg border border-border p-3 mb-2 space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            placeholder="Label (AR)"
                            value={draft.labelAr}
                            onChange={(e) =>
                              setVariantDrafts(
                                variantDrafts.map((d, i) =>
                                  i === index ? { ...d, labelAr: e.target.value } : d,
                                ),
                              )
                            }
                            className={inputClass}
                            aria-label="Variant label (Arabic)"
                          />
                          <input
                            type="text"
                            placeholder="Label (EN)"
                            value={draft.labelEn}
                            onChange={(e) =>
                              setVariantDrafts(
                                variantDrafts.map((d, i) =>
                                  i === index ? { ...d, labelEn: e.target.value } : d,
                                ),
                              )
                            }
                            className={inputClass}
                            aria-label="Variant label (English)"
                          />
                        </div>
                        <div className="flex gap-2">
                          <input
                            type="number"
                            step="0.01"
                            placeholder="Δ Price JOD"
                            value={draft.priceDelta}
                            onChange={(e) =>
                              setVariantDrafts(
                                variantDrafts.map((d, i) =>
                                  i === index ? { ...d, priceDelta: e.target.value } : d,
                                ),
                              )
                            }
                            className={`${inputClass} w-24`}
                            aria-label="Variant price difference in JOD"
                          />
                          <input
                            type="number"
                            min="0"
                            step="1"
                            placeholder="Stock"
                            value={draft.stock}
                            onChange={(e) =>
                              setVariantDrafts(
                                variantDrafts.map((d, i) =>
                                  i === index ? { ...d, stock: e.target.value } : d,
                                ),
                              )
                            }
                            className={`${inputClass} w-20`}
                            aria-label="Variant stock"
                          />
                          <input
                            type="text"
                            placeholder="#Hex"
                            dir="ltr"
                            maxLength={9}
                            value={draft.colorHex}
                            onChange={(e) =>
                              setVariantDrafts(
                                variantDrafts.map((d, i) =>
                                  i === index ? { ...d, colorHex: e.target.value } : d,
                                ),
                              )
                            }
                            className={`${inputClass} w-20`}
                            aria-label="Variant swatch color, hex"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="text-muted-foreground hover:text-destructive shrink-0"
                            aria-label="Remove variant"
                            onClick={() => setVariantDrafts(variantDrafts.filter((_, i) => i !== index))}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      </div>
                    ))}
                    {variantDrafts.length > 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Variant stock replaces the single Stock field at checkout — customers must pick one.
                      </p>
                    ) : null}
                  </div>
                  <div className="space-y-4">
                    <div>
                      <label htmlFor="np-image" className="text-sm font-medium mb-1 block">
                        Product Image
                      </label>
                      <label
                        htmlFor="np-image"
                        className="flex items-center justify-center w-full px-4 py-2 bg-muted/50 border border-dashed border-border rounded-lg cursor-pointer hover:bg-muted/80 transition-colors"
                      >
                        <Upload className="size-4 mr-2 text-muted-foreground" />
                        <span className="text-sm text-muted-foreground font-medium truncate">
                          {imageFile ? imageFile.name : "Upload Image (JPEG/PNG/WebP, max 5MB)"}
                        </span>
                        <input
                          id="np-image"
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          ref={fileInputRef}
                          onChange={(e) => {
                            const file = e.target.files?.[0]
                            if (!file) return
                            const error = validateImage(file)
                            if (error) {
                              toast.error(error)
                              e.target.value = ""
                              return
                            }
                            setImageFile(file)
                            setNewProduct({ ...newProduct, imageUrl: "" })
                          }}
                        />
                      </label>
                    </div>
                    <div className="flex items-center">
                      <div className="h-px bg-border flex-1"></div>
                      <span className="px-2 text-xs text-muted-foreground uppercase font-medium">
                        Or
                      </span>
                      <div className="h-px bg-border flex-1"></div>
                    </div>
                    <div>
                      <label htmlFor="np-url" className="text-sm font-medium mb-1 block">
                        Image URL
                      </label>
                      <input
                        id="np-url"
                        type="url"
                        value={newProduct.imageUrl}
                        onChange={(e) => {
                          setNewProduct({ ...newProduct, imageUrl: e.target.value })
                          setImageFile(null)
                          if (fileInputRef.current) fileInputRef.current.value = ""
                        }}
                        placeholder="https://..."
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <Button type="submit" className="w-full" disabled={isAdding}>
                    {isAdding ? "Adding..." : "List Product"}
                  </Button>
                </form>
              </div>
            </div>

            <div className="lg:col-span-2">
              <div className="bg-background rounded-2xl border border-border shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-border flex items-center justify-between bg-muted/20">
                  <h2 className="font-semibold flex items-center gap-2">
                    <Package className="size-5" />
                    Your Products
                  </h2>
                  <div className="flex items-center gap-2">
                    {lowStockCount > 0 ? (
                      <span
                        className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20"
                        role="status"
                      >
                        <AlertTriangle className="size-3" aria-hidden />
                        {lowStockCount} low
                      </span>
                    ) : null}
                    {outOfStockCount > 0 ? (
                      <span
                        className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-600/20"
                        role="status"
                      >
                        <XCircle className="size-3" aria-hidden />
                        {outOfStockCount} out
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="p-0 max-h-[32rem] overflow-y-auto">
                  {loading ? (
                    <div className="p-6 text-center text-muted-foreground">Loading products...</div>
                  ) : products.length === 0 ? (
                    <div className="p-8 text-center text-muted-foreground">
                      <ImageIcon className="size-12 mx-auto text-muted-foreground/50 mb-3" />
                      <p>No products listed yet.</p>
                    </div>
                  ) : (
                    <ul className="divide-y divide-border">
                      {products.map((p) => (
                        <li
                          key={p.id}
                          className="p-4 sm:px-6 flex items-center gap-4 hover:bg-muted/10 transition-colors"
                        >
                          <div className="size-16 rounded-lg border border-border bg-muted shrink-0 overflow-hidden relative flex items-center justify-center">
                            {p.imageUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={p.imageUrl}
                                alt={p.name}
                                className="object-cover w-full h-full"
                                referrerPolicy="no-referrer"
                                loading="lazy"
                              />
                            ) : (
                              <ImageIcon className="size-6 text-muted-foreground" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-medium truncate">{p.name}</p>
                            <p className="text-sm text-muted-foreground capitalize">
                              {p.category} &middot; {p.stock} in stock
                              {productState(p) === "low" ? (
                                <span className="ms-2 inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20">
                                  Low stock
                                </span>
                              ) : null}
                              {productState(p) === "out" ? (
                                <span className="ms-2 inline-flex items-center rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-600/20">
                                  Out of stock
                                </span>
                              ) : null}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-semibold">{p.price.toFixed(2)} JOD</p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "orders" && (
          <div className="bg-background rounded-2xl border border-border shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-border flex items-center justify-between bg-muted/20">
              <h2 className="font-semibold flex items-center gap-2">
                <ShoppingCart className="size-5" />
                Customer Orders
              </h2>
              {selectedOrders.length > 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted-foreground mr-2">
                    {selectedOrders.length} selected
                  </span>
                  <select
                    onChange={(e) => {
                      if (e.target.value) {
                        updateBulkOrderStatus(e.target.value)
                        e.target.value = ""
                      }
                    }}
                    className="text-xs px-2 py-1.5 rounded-full font-medium border ring-1 ring-inset bg-background"
                    aria-label="Bulk update status"
                  >
                    <option value="">Bulk Update Status...</option>
                    {ORDER_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s[0].toUpperCase() + s.slice(1)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {loadingOrders ? (
              <div
                className="p-12 text-center text-muted-foreground flex flex-col items-center"
                role="status"
              >
                <Clock className="size-8 animate-pulse mb-3 opacity-50" />
                <p>Loading your orders...</p>
              </div>
            ) : orders.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground flex flex-col items-center">
                <CheckCircle className="size-12 mx-auto text-muted-foreground/30 mb-3" />
                <p>You have no orders yet.</p>
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[40rem] overflow-y-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-muted/30 text-muted-foreground sticky top-0">
                    <tr>
                      <th className="px-6 py-4 font-medium">
                        <input
                          type="checkbox"
                          checked={selectedOrders.length === orders.length && orders.length > 0}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedOrders(orders.map((o) => o.id))
                            } else {
                              setSelectedOrders([])
                            }
                          }}
                          aria-label="Select all orders"
                          className="rounded border-gray-300 text-primary focus:ring-primary"
                        />
                      </th>
                      <th className="px-6 py-4 font-medium">Order ID</th>
                      <th className="px-6 py-4 font-medium">Date</th>
                      <th className="px-6 py-4 font-medium">Customer Details</th>
                      <th className="px-6 py-4 font-medium">Items</th>
                      <th className="px-6 py-4 font-medium text-right">Total</th>
                      <th className="px-6 py-4 font-medium">Status Update</th>
                      <th className="px-6 py-4 font-medium">Invoice</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {orders.map((order) => (
                      <tr key={order.id} className="hover:bg-muted/10 transition-colors">
                        <td className="px-6 py-4">
                          <input
                            type="checkbox"
                            checked={selectedOrders.includes(order.id)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedOrders([...selectedOrders, order.id])
                              } else {
                                setSelectedOrders(selectedOrders.filter((id) => id !== order.id))
                              }
                            }}
                            aria-label={`Select order ${order.id}`}
                            className="rounded border-gray-300 text-primary focus:ring-primary"
                          />
                        </td>
                        <td className="px-6 py-4">
                          <span className="font-mono text-xs">{order.id}</span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-muted-foreground">
                          {order.createdAt
                            ? new Date(order.createdAt.seconds * 1000).toLocaleDateString()
                            : "Just now"}
                        </td>
                        <td className="px-6 py-4">
                          <div className="font-medium">{order.buyerName}</div>
                          <div className="text-xs text-muted-foreground">{order.buyerPhone}</div>
                          <div className="text-xs text-muted-foreground truncate max-w-[150px]">
                            {order.buyerAddress}
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <ul className="text-xs space-y-1">
                            {order.items.map((item, i) => (
                              <li key={i} className="w-44 max-w-[200px]">
                                <div className="flex justify-between">
                                  <span className="truncate pr-2">
                                    {item.quantity}x {item.name}
                                  </span>
                                  <span className="text-muted-foreground">
                                    {(item.price * item.quantity).toFixed(2)} JOD
                                  </span>
                                </div>
                                {item.prescription ? (
                                  <details className="mt-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-1">
                                    <summary className="cursor-pointer text-[11px] font-semibold text-emerald-800 select-none">
                                      Rx — prescription
                                    </summary>
                                    <dl className="mt-1 space-y-0.5 text-[11px] text-emerald-900">
                                      {prescriptionRows(item.prescription).map((row) => (
                                        <div key={row.label} className="flex justify-between gap-2">
                                          <dt className="font-medium">{row.label}</dt>
                                          <dd dir="ltr" className="text-end">{row.value}</dd>
                                        </div>
                                      ))}
                                    </dl>
                                  </details>
                                ) : null}
                              </li>
                            ))}
                          </ul>
                        </td>
                        <td className="px-6 py-4 text-right font-semibold">
                          {order.total.toFixed(2)} JOD
                        </td>
                        <td className="px-6 py-4">
                          <select
                            value={order.status}
                            onChange={(e) => updateOrderStatus(order.id, e.target.value)}
                            className={`text-xs px-2 py-1.5 rounded-full font-medium border-0 ring-1 ring-inset ${statusBadgeClass(order.status)}`}
                            aria-label={`Update status for order ${order.id}`}
                          >
                            {ORDER_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s[0].toUpperCase() + s.slice(1)}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-6 py-4">
                          <Link
                            href={`/invoice/${order.id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary hover:text-primary"
                          >
                            <FileText className="size-3.5" aria-hidden />
                            Invoice
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  )
}
