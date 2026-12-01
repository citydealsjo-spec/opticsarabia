"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { auth, db } from "@/lib/firebase";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { collection, query, getDocs, orderBy, getDoc, doc, updateDoc, serverTimestamp, arrayUnion, limit as limitDocs, addDoc } from "firebase/firestore";
import { ShieldCheck, Search, ShoppingCart, Calendar, LogOut, Printer, Download, DollarSign, Users, RotateCcw, Wallet, Ticket, Star, Truck, Package, Sparkles, Inbox, BarChart3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/i18n";
import { adminFetch, adminErrorText } from "@/components/admin/api";
import { AdminPayoutsTab } from "@/components/admin/payouts-tab"
import { AdminCouponsTab } from "@/components/admin/coupons-tab"
import { AdminReviewsTab } from "@/components/admin/reviews-tab"
import { AdminShippingTab } from "@/components/admin/shipping-tab"
import { AdminReturnsTab } from "@/components/admin/returns-tab";
import { buildOrderStatusNotification, isNotifiableUser } from "@/lib/notifications";
import { AdminMessagesTab } from "@/components/admin/messages-tab";
import { AdminMetricsTab } from "@/components/admin/metrics-tab"

interface AdminProduct {
  id: string;
  name: string;
  price: number;
  category: string;
  stock: number;
  imageUrl?: string;
  shopName?: string;
  featured?: boolean;
  createdAt: { seconds: number; nanoseconds: number } | null;
}

interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: string;
  shopName?: string;
  city?: string;
  status?: string;
  createdAt: { seconds: number; nanoseconds: number } | null;
}

interface OrderLine {
  id: string;
  name: string;
  price: number;
  quantity: number;
}

interface Order {
  id: string;
  cartGroupId: string;
  shopId: string;
  buyerId?: string;
  buyerName: string;
  buyerPhone: string;
  buyerAddress: string;
  total: number;
  status: string;
  items: OrderLine[];
  createdAt: { seconds: number; nanoseconds: number } | null;
}

/** Canonical order statuses (keep in sync with firestore.rules). */
const ORDER_STATUSES = ["pending", "confirmed", "shipped", "out_for_delivery", "delivered", "cancelled"] as const;

/** Tiny {key} template interpolation for translation strings. */
function fmt(tpl: string, vars: Record<string, string | number>): string {
  return Object.entries(vars).reduce(
    (s, [k, v]) => s.replaceAll(`{${k}}`, String(v)),
    tpl,
  );
}

export default function AdminDashboard() {
  const router = useRouter();
  const { t, lang } = useLanguage();
  const a = t.admin;
  const [userLoading, setUserLoading] = useState(true);
  const [currentUid, setCurrentUid] = useState("");

  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedOrders, setSelectedOrders] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [printOrder, setPrintOrder] = useState<Order | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [activeTab, setActiveTab] = useState("orders");
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [featuredBusy, setFeaturedBusy] = useState<string[]>([]);

  const itemsPerPage = 10;
  const dateLocale = lang === "ar" ? "ar-JO" : "en-GB";

  const fetchOrders = async () => {
    try {
      const q = query(collection(db, "orders"), orderBy("createdAt", "desc"));
      const querySnapshot = await getDocs(q);
      const fetchedOrders: Order[] = [];
      querySnapshot.forEach((doc) => {
        fetchedOrders.push({ id: doc.id, ...doc.data() } as Order);
      });
      setOrders(fetchedOrders);
    } catch (error) {
      console.error("Error fetching orders:", error);
    } finally {
      setLoading(false);
    }
  };

  const fetchUsers = async () => {
    try {
      const q = query(collection(db, "users"), orderBy("createdAt", "desc"));
      const querySnapshot = await getDocs(q);
      const fetchedUsers: AdminUser[] = [];
      querySnapshot.forEach((doc) => {
        fetchedUsers.push({ id: doc.id, ...(doc.data() as Omit<AdminUser, "id">) });
      });
      setUsers(fetchedUsers);
    } catch (error) {
      console.error("Error fetching users:", error);
    } finally {
      setLoadingUsers(false);
    }
  };

  const fetchProducts = async () => {
    try {
      const q = query(collection(db, "products"), orderBy("createdAt", "desc"), limitDocs(100));
      const querySnapshot = await getDocs(q);
      const fetched: AdminProduct[] = [];
      querySnapshot.forEach((doc) => {
        fetched.push({ id: doc.id, ...(doc.data() as Omit<AdminProduct, "id">) });
      });
      setProducts(fetched);
    } catch (error) {
      console.error("Error fetching products:", error);
    } finally {
      setLoadingProducts(false);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        // No dedicated admin login: the vendor/admin sign-in routes admins here.
        router.push("/vendor/login");
        return;
      }
      try {
        setCurrentUid(user.uid);
        // Admin identity lives ONLY in the admins/{uid} registry (see firestore.rules).
        const adminDoc = await getDoc(doc(db, "admins", user.uid));
        if (adminDoc.exists()) {
          fetchOrders();
          fetchUsers();
          fetchProducts();
          setUserLoading(false);
          return;
        }
        // Signed in but not an admin: send them to the area their role owns.
        const profile = await getDoc(doc(db, "users", user.uid));
        const role = profile.exists() ? profile.data().role : "buyer";
        toast.error(a.errors.forbidden);
        router.push(role === "shop" || role === "wholesaler" ? "/vendor/dashboard" : "/account");
      } catch (error) {
        console.error("[admin-dashboard] access check failed:", error);
        toast.error(a.errors.generic);
        router.push("/vendor/login");
      }
    });
    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  const updateUserRole = async (userId: string, newRole: string) => {
    if (userId === currentUid) {
      toast.error(a.users.selfRole);
      return;
    }
    try {
      await adminFetch(`/api/admin/users/role`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUid: userId, newRole }),
      });
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, role: newRole } : u));
      toast.success(fmt(a.users.roleUpdated, { role: a.users.roles[newRole as keyof typeof a.users.roles] ?? newRole }));
    } catch (error) {
      console.error("Error updating user role:", error);
      toast.error(adminErrorText(error, a.errors));
    }
  };

  // SUPER-ADMIN: suspend / reactivate an account (rejected at checkout).
  const updateUserStatus = async (userId: string, status: 'active' | 'suspended') => {
    if (userId === currentUid) {
      toast.error(a.users.selfStatus);
      return;
    }
    try {
      await adminFetch(`/api/admin/users/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUid: userId, status }),
      });
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, status } : u));
      toast.success(status === 'suspended' ? a.users.suspendedToast : a.users.reactivatedToast);
    } catch (error) {
      console.error("Error updating user status:", error);
      toast.error(adminErrorText(error, a.errors));
    }
  };

  const filteredOrders = orders.filter(o =>
    o.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
    o.buyerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
    o.buyerPhone.includes(searchTerm) ||
    o.shopId.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / itemsPerPage));
  // Clamp the visible page during render — keeps pagination valid when the
  // search filter shrinks the result set without needing an effect.
  const safePage = Math.min(currentPage, totalPages);
  const indexOfLastItem = safePage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentItems = filteredOrders.slice(indexOfFirstItem, indexOfLastItem);

  const totalRevenue = filteredOrders.reduce((sum, order) => sum + (order.total || 0), 0);

  /** Best-effort in-app notification to the buyer (skips guest buyers). */
  const notifyBuyer = async (order: Order, newStatus: string) => {
    if (!isNotifiableUser(order.buyerId)) return;
    try {
      await addDoc(collection(db, "notifications"), {
        ...buildOrderStatusNotification({
          buyerId: order.buyerId!,
          orderId: order.id,
          status: newStatus,
          senderId: currentUid,
        }),
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      console.error("Failed to notify the buyer:", error);
    }
  };

  const updateOrderStatus = async (orderId: string, newStatus: string) => {
    try {
      // Every status change appends a tracking event the buyer can follow.
      await updateDoc(doc(db, "orders", orderId), {
        status: newStatus,
        tracking: arrayUnion({ status: newStatus, at: serverTimestamp() }),
        updatedAt: serverTimestamp(),
      });
      const order = orders.find((o) => o.id === orderId);
      if (order) void notifyBuyer(order, newStatus);
      setOrders(orders.map(o => o.id === orderId ? { ...o, status: newStatus } : o));
      toast.success(fmt(a.orders.updatedToast, { status: a.orders.statuses[newStatus as keyof typeof a.orders.statuses] ?? newStatus }));
    } catch (error) {
      console.error("Error updating order status:", error);
      toast.error(a.orders.updatedFailed);
    }
  };

  const updateBulkOrderStatus = async (newStatus: string) => {
    if (selectedOrders.length === 0) return;
    try {
      const promises = selectedOrders.map(id => updateDoc(doc(db, "orders", id), {
        status: newStatus,
        tracking: arrayUnion({ status: newStatus, at: serverTimestamp() }),
        updatedAt: serverTimestamp(),
      }));
      await Promise.all(promises);
      selectedOrders.forEach((id) => {
        const order = orders.find((o) => o.id === id);
        if (order) void notifyBuyer(order, newStatus);
      });
      setOrders(orders.map(o => selectedOrders.includes(o.id) ? { ...o, status: newStatus } : o));
      setSelectedOrders([]);
      toast.success(fmt(a.orders.bulkUpdatedToast, { n: selectedOrders.length }));
    } catch (error) {
      console.error("Error updating bulk order status:", error);
      toast.error(a.orders.bulkUpdatedFailed);
    }
  };

  /** Toggle the homepage "featured" flag (admin-only via rules). */
  const toggleFeatured = async (product: AdminProduct) => {
    const next = !product.featured;
    setFeaturedBusy((busy) => [...busy, product.id]);
    try {
      await updateDoc(doc(db, "products", product.id), {
        featured: next,
        updatedAt: serverTimestamp(),
      });
      setProducts(products.map((p) => (p.id === product.id ? { ...p, featured: next } : p)));
      toast.success(next ? fmt(a.products.featuredToast, { name: product.name }) : fmt(a.products.unfeaturedToast, { name: product.name }));
    } catch (error) {
      console.error("Error toggling featured:", error);
      toast.error(a.products.featuredFailed);
    } finally {
      setFeaturedBusy((busy) => busy.filter((id) => id !== product.id));
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    router.push("/");
  };

  const handlePrint = (order: Order) => {
    setPrintOrder(order);
    setTimeout(() => {
      window.print();
    }, 100);
    // Clear the receipt after printing so it never flashes on screen.
    setTimeout(() => setPrintOrder(null), 500);
  };

  const handleExportCSV = () => {
    if (filteredOrders.length === 0) return;

    const headers = [a.orders.colId, a.orders.colDate, a.orders.colBuyer, a.print.phone, a.orders.colShop, a.orders.colStatus, a.orders.colTotal];

    const csvContent = [
      headers.join(","),
      ...filteredOrders.map(order => [
        order.id,
        order.createdAt ? new Date(order.createdAt.seconds * 1000).toLocaleDateString(dateLocale) : a.orders.justNow,
        `"${order.buyerName.replace(/"/g, '""')}"`,
        `"${order.buyerPhone.replace(/"/g, '""')}"`,
        order.shopId,
        a.orders.statuses[order.status as keyof typeof a.orders.statuses] ?? order.status,
        order.total.toFixed(2)
      ].join(","))
    ].join("\n");

    const blob = new Blob(["\uFEFF" + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `orders_export_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (userLoading) return <div className="min-h-screen flex items-center justify-center">{a.loading}</div>;

  const tabButton = (key: string, icon: React.ReactNode, label: string) => (
    <button
      onClick={() => setActiveTab(key)}
      className={`px-4 py-2 font-medium text-sm border-b-2 transition-colors flex items-center gap-2 ${
        activeTab === key
          ? "border-primary text-primary"
          : "border-transparent text-muted-foreground hover:text-foreground hover:border-border"
      }`}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <>
    <div className="min-h-screen bg-muted/30 flex flex-col print:hidden" dir={t.dir}>
      <header className="bg-background border-b border-border sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-6 text-primary" />
            <h1 className="font-semibold text-lg">{a.title}</h1>
          </div>
          <Button variant="ghost" size="sm" onClick={handleLogout}>
            <LogOut className="size-4 mr-2 rtl:ml-2 rtl:mr-0" />
            {a.logout}
          </Button>
        </div>
      </header>

      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-6 bg-background rounded-2xl border border-border shadow-sm p-6 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-medium text-muted-foreground">{a.revenueLabel}</h2>
            <p className="text-3xl font-bold mt-1" dir="ltr">{totalRevenue.toFixed(2)} JOD</p>
          </div>
          <div className="p-4 bg-primary/10 rounded-full">
            <DollarSign className="size-8 text-primary" />
          </div>
        </div>

        <div className="flex items-center gap-4 border-b border-border mb-8 overflow-x-auto">
          {tabButton("orders", <ShoppingCart className="size-4" />, a.tabs.orders)}
          {tabButton("users", <Users className="size-4" />, a.tabs.users)}
          {tabButton("returns", <RotateCcw className="size-4" />, a.tabs.returns)}
          {tabButton("payouts", <Wallet className="size-4" />, a.tabs.payouts)}
          {tabButton("coupons", <Ticket className="size-4" />, a.tabs.coupons)}
          {tabButton("reviews", <Star className="size-4" />, a.tabs.reviews)}
          {tabButton("products", <Package className="size-4" />, a.tabs.products)}
          {tabButton("messages", <Inbox className="size-4" />, a.tabs.messages)}
          {tabButton("shipping", <Truck className="size-4" />, a.tabs.shipping)}
          {tabButton("metrics", <BarChart3 className="size-4" />, a.tabs.metrics)}
        </div>

        {activeTab === "metrics" && <AdminMetricsTab />}

        {activeTab === "orders" && (
          <div className="bg-background rounded-2xl border border-border shadow-sm overflow-hidden">
            <div className="p-6 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-muted/20">
              <h2 className="text-xl font-bold">{a.orders.title}</h2>

              <div className="flex flex-col sm:flex-row items-center gap-3">
              {selectedOrders.length > 0 && (
                <div className="flex items-center gap-2 mr-4 rtl:ml-4 rtl:mr-0">
                  <span className="text-sm text-muted-foreground mr-2 rtl:ml-2 rtl:mr-0">{selectedOrders.length} {a.orders.selected}</span>
                  <select
                    onChange={(e) => {
                      if (e.target.value) {
                        updateBulkOrderStatus(e.target.value);
                        e.target.value = "";
                      }
                    }}
                    className="text-xs px-2 py-1.5 rounded-full font-medium border ring-1 ring-inset bg-background"
                  >
                    <option value="">{a.orders.bulkStatus}</option>
                    {ORDER_STATUSES.map((s) => (
                      <option key={s} value={s}>{a.orders.statuses[s]}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="relative max-w-sm w-full">
                <Search className="absolute left-3 rtl:left-auto rtl:right-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder={a.orders.searchPlaceholder}
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-9 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <Button variant="outline" size="sm" onClick={handleExportCSV} disabled={filteredOrders.length === 0}>
                <Download className="size-4 mr-2 rtl:ml-2 rtl:mr-0" />
                {a.orders.exportCsv}
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            {loading ? (
              <div className="p-8 text-center text-muted-foreground">{a.orders.loading}</div>
            ) : filteredOrders.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground">
                <ShoppingCart className="size-12 mx-auto text-muted-foreground/50 mb-3" />
                <p>{a.orders.empty}</p>
              </div>
            ) : (
              <table className="w-full text-start text-sm whitespace-nowrap">
                <thead className="bg-muted/40 border-b border-border">
                  <tr>
                    <th className="px-6 py-4 font-medium text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={selectedOrders.length === currentItems.length && currentItems.length > 0}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedOrders(currentItems.map(o => o.id));
                          } else {
                            setSelectedOrders([]);
                          }
                        }}
                        className="rounded border-gray-300 text-primary focus:ring-primary"
                      />
                    </th>
                    <th className="px-6 py-4 font-medium text-muted-foreground">{a.orders.colId}</th>
                    <th className="px-6 py-4 font-medium text-muted-foreground">{a.orders.colDate}</th>
                    <th className="px-6 py-4 font-medium text-muted-foreground">{a.orders.colBuyer}</th>
                    <th className="px-6 py-4 font-medium text-muted-foreground">{a.orders.colShop}</th>
                    <th className="px-6 py-4 font-medium text-muted-foreground">{a.orders.colStatus}</th>
                    <th className="px-6 py-4 font-medium text-muted-foreground text-end">{a.orders.colTotal}</th>
                    <th className="px-6 py-4 font-medium text-muted-foreground text-end">{a.orders.colActions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {currentItems.map(order => (
                    <tr key={order.id} className="hover:bg-muted/10 transition-colors group">
                      <td className="px-6 py-4">
                        <input
                          type="checkbox"
                          checked={selectedOrders.includes(order.id)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedOrders([...selectedOrders, order.id]);
                            } else {
                              setSelectedOrders(selectedOrders.filter(id => id !== order.id));
                            }
                          }}
                          className="rounded border-gray-300 text-primary focus:ring-primary"
                        />
                      </td>
                      <td className="px-6 py-4">
                        <span className="font-mono text-xs">{order.id}</span>
                        <div className="text-xs text-muted-foreground mt-1 group-hover:text-primary transition-colors">
                          {fmt(a.orders.itemsCount, { n: order.items.length })}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-1.5 text-muted-foreground">
                          <Calendar className="size-3.5" />
                          {order.createdAt ? new Date(order.createdAt.seconds * 1000).toLocaleDateString(dateLocale) : a.orders.justNow}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="font-medium">{order.buyerName}</div>
                        <div className="text-xs text-muted-foreground mt-0.5">{order.buyerPhone}</div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="font-mono text-xs truncate max-w-[120px] inline-block">{order.shopId}</span>
                      </td>
                      <td className="px-6 py-4">
                        <select
                          value={order.status}
                          onChange={(e) => updateOrderStatus(order.id, e.target.value)}
                          className={`text-xs px-2 py-1.5 rounded-full font-medium border-0 ring-1 ring-inset ${
                            order.status === 'delivered' ? 'bg-green-50 text-green-700 ring-green-600/20' :
                            order.status === 'confirmed' ? 'bg-blue-50 text-blue-700 ring-blue-600/20' :
                            order.status === 'shipped' ? 'bg-indigo-50 text-indigo-700 ring-indigo-600/20' :
                            order.status === 'out_for_delivery' ? 'bg-cyan-50 text-cyan-700 ring-cyan-600/20' :
                            order.status === 'cancelled' ? 'bg-red-50 text-red-700 ring-red-600/20' :
                            'bg-yellow-50 text-yellow-800 ring-yellow-600/20'
                          }`}
                          aria-label={`${a.orders.colStatus} — ${order.id}`}
                        >
                          {ORDER_STATUSES.map((s) => (
                            <option key={s} value={s}>{a.orders.statuses[s]}</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-6 py-4 text-end font-semibold" dir="ltr">
                        {order.total.toFixed(2)} JOD
                      </td>
                      <td className="px-6 py-4 text-end">
                        <Button variant="outline" size="sm" onClick={() => handlePrint(order)}>
                          <Printer className="size-4 mr-2 rtl:ml-2 rtl:mr-0" /> {a.orders.print}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {!loading && totalPages > 1 && (
            <div className="p-4 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-4 bg-muted/10">
              <div className="text-sm text-muted-foreground">
                {fmt(a.orders.showing, {
                  from: filteredOrders.length === 0 ? 0 : indexOfFirstItem + 1,
                  to: Math.min(indexOfLastItem, filteredOrders.length),
                  total: filteredOrders.length,
                })}
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage(p => Math.max(1, Math.min(p - 1, totalPages)))}
                  disabled={safePage === 1}
                >
                  {a.orders.prev}
                </Button>
                <div className="flex items-center px-4 text-sm font-medium">
                  {fmt(a.orders.page, { page: safePage, total: totalPages })}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  disabled={safePage === totalPages}
                >
                  {a.orders.next}
                </Button>
              </div>
            </div>
          )}
        </div>
        )}

        {activeTab === "returns" && <AdminReturnsTab />}

        {activeTab === "payouts" && <AdminPayoutsTab />}

        {activeTab === "coupons" && <AdminCouponsTab />}

        {activeTab === "reviews" && <AdminReviewsTab />}

        {activeTab === "shipping" && <AdminShippingTab />}

        {activeTab === "messages" && <AdminMessagesTab />}

        {activeTab === "products" && (
          <div className="bg-background rounded-2xl border border-border shadow-sm overflow-hidden">
            <div className="p-6 border-b border-border bg-muted/20 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold">{a.products.title}</h2>
                <p className="text-sm text-muted-foreground mt-1">
                  {a.products.subtitle}
                </p>
              </div>
              <div className="p-3 bg-primary/10 rounded-full">
                <Sparkles className="size-6 text-primary" />
              </div>
            </div>
            <div className="overflow-x-auto max-h-[40rem] overflow-y-auto">
              {loadingProducts ? (
                <div className="p-8 text-center text-muted-foreground">{a.products.loading}</div>
              ) : products.length === 0 ? (
                <div className="p-12 text-center text-muted-foreground">{a.products.empty}</div>
              ) : (
                <table className="w-full text-start text-sm whitespace-nowrap">
                  <thead className="bg-muted/40 border-b border-border sticky top-0">
                    <tr>
                      <th className="px-6 py-4 font-medium text-muted-foreground">{a.products.colProduct}</th>
                      <th className="px-6 py-4 font-medium text-muted-foreground">{a.products.colShop}</th>
                      <th className="px-6 py-4 font-medium text-muted-foreground">{a.products.colPrice}</th>
                      <th className="px-6 py-4 font-medium text-muted-foreground">{a.products.colStock}</th>
                      <th className="px-6 py-4 font-medium text-muted-foreground text-end">{a.products.colFeatured}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {products.map((p) => (
                      <tr key={p.id} className="hover:bg-muted/10 transition-colors">
                        <td className="px-6 py-3">
                          <div className="flex items-center gap-3">
                            <div className="size-11 rounded-lg border border-border bg-muted overflow-hidden flex items-center justify-center shrink-0">
                              {p.imageUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={p.imageUrl} alt={p.name} className="object-cover w-full h-full" referrerPolicy="no-referrer" loading="lazy" />
                              ) : (
                                <Package className="size-5 text-muted-foreground/50" />
                              )}
                            </div>
                            <span className="font-medium truncate max-w-[220px]">{p.name}</span>
                          </div>
                        </td>
                        <td className="px-6 py-3 text-muted-foreground">
                          {p.shopName ? <span className="truncate max-w-[140px] inline-block">{p.shopName}</span> : <span className="font-mono text-xs">{a.products.directShop}</span>}
                        </td>
                        <td className="px-6 py-3 font-semibold" dir="ltr">{p.price.toFixed(2)} JOD</td>
                        <td className="px-6 py-3 text-muted-foreground">{p.stock}</td>
                        <td className="px-6 py-3 text-end">
                          <Button
                            variant={p.featured ? "default" : "outline"}
                            size="sm"
                            disabled={featuredBusy.includes(p.id)}
                            onClick={() => toggleFeatured(p)}
                            aria-pressed={p.featured}
                            aria-label={`${a.products.colFeatured} — ${p.name}`}
                          >
                            <Star className={`size-4 mr-2 rtl:ml-2 rtl:mr-0 ${p.featured ? "fill-current" : ""}`} />
                            {p.featured ? a.products.featured : a.products.feature}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {activeTab === "users" && (
          <div className="bg-background rounded-2xl border border-border shadow-sm overflow-hidden">
            <div className="p-6 border-b border-border bg-muted/20">
              <h2 className="text-xl font-bold">{a.users.title}</h2>
            </div>
            <div className="overflow-x-auto">
              {loadingUsers ? (
                <div className="p-8 text-center text-muted-foreground">{a.users.loading}</div>
              ) : users.length === 0 ? (
                <div className="p-12 text-center text-muted-foreground">{a.users.empty}</div>
              ) : (
                <table className="w-full text-start text-sm whitespace-nowrap">
                  <thead className="bg-muted/40 border-b border-border">
                    <tr>
                      <th className="px-6 py-4 font-medium text-muted-foreground">{a.users.colId}</th>
                      <th className="px-6 py-4 font-medium text-muted-foreground">{a.users.colName}</th>
                      <th className="px-6 py-4 font-medium text-muted-foreground">{a.users.colEmail}</th>
                      <th className="px-6 py-4 font-medium text-muted-foreground">{a.users.colRole}</th>
                      <th className="px-6 py-4 font-medium text-muted-foreground">{a.users.colStatus}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {users.map((u) => (
                      <tr key={u.id} className="hover:bg-muted/10 transition-colors">
                        <td className="px-6 py-4 font-mono text-xs text-muted-foreground">{u.id}</td>
                        <td className="px-6 py-4 font-medium">{u.name}</td>
                        <td className="px-6 py-4 text-muted-foreground">{u.email}</td>
                        <td className="px-6 py-4">
                          <select
                            value={u.role}
                            onChange={(e) => updateUserRole(u.id, e.target.value)}
                            disabled={u.id === currentUid}
                            title={u.id === currentUid ? a.users.selfRoleTitle : undefined}
                            className="text-xs px-2 py-1.5 rounded-md font-medium border-0 ring-1 ring-inset ring-border bg-background disabled:opacity-50"
                            aria-label={`${a.users.colRole} — ${u.email}`}
                          >
                            {(["buyer", "shop", "wholesaler", "admin"] as const).map((role) => (
                              <option key={role} value={role}>{a.users.roles[role]}</option>
                            ))}
                          </select>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                                u.status === "suspended"
                                  ? "bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/20"
                                  : "bg-green-50 text-green-700 ring-1 ring-inset ring-green-600/20"
                              }`}
                            >
                              {u.status === "suspended" ? a.users.suspended : a.users.active}
                            </span>
                            {u.id !== currentUid && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  updateUserStatus(u.id, u.status === "suspended" ? "active" : "suspended")
                                }
                                title={
                                  u.role === "admin" && u.status !== "suspended"
                                    ? a.users.demoteFirst
                                    : undefined
                                }
                                aria-label={`${u.status === "suspended" ? a.users.reactivate : a.users.suspend} — ${u.email}`}
                              >
                                {u.status === "suspended" ? a.users.reactivate : a.users.suspend}
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
      </main>
    </div>

    {printOrder && (
      <div className="hidden print:block bg-white p-8 w-full max-w-3xl mx-auto text-black">
        <div className="flex justify-between items-start mb-8 border-b border-gray-200 pb-4">
          <div>
            <h1 className="text-3xl font-bold mb-2">{a.print.title}</h1>
            <p className="text-sm text-gray-500">{a.print.orderId} {printOrder.id}</p>
            <p className="text-sm text-gray-500">{a.print.date} {printOrder.createdAt ? new Date(printOrder.createdAt.seconds * 1000).toLocaleDateString(dateLocale) : a.orders.justNow}</p>
          </div>
          <div className="text-end">
            <h2 className="font-semibold text-lg">{printOrder.shopId}</h2>
          </div>
        </div>

        <div className="mb-8">
          <h3 className="font-semibold text-lg border-b border-gray-200 pb-2 mb-4">{a.print.customer}</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-sm text-gray-500 mb-1">{a.print.name}</p>
              <p className="font-medium">{printOrder.buyerName}</p>
            </div>
            <div>
              <p className="text-sm text-gray-500 mb-1">{a.print.phone}</p>
              <p className="font-medium">{printOrder.buyerPhone}</p>
            </div>
            <div className="col-span-2">
              <p className="text-sm text-gray-500 mb-1">{a.print.address}</p>
              <p className="font-medium">{printOrder.buyerAddress}</p>
            </div>
          </div>
        </div>

        <div className="mb-8">
          <h3 className="font-semibold text-lg border-b border-gray-200 pb-2 mb-4">{a.print.items}</h3>
          <table className="w-full text-start">
            <thead>
              <tr className="border-b border-gray-200">
                <th className="py-2 text-gray-600 font-medium">{a.print.item}</th>
                <th className="py-2 text-gray-600 font-medium">{a.print.qty}</th>
                <th className="py-2 text-end text-gray-600 font-medium">{a.print.price}</th>
                <th className="py-2 text-end text-gray-600 font-medium">{a.print.total}</th>
              </tr>
            </thead>
            <tbody>
              {printOrder.items.map((item, idx) => (
                <tr key={idx} className="border-b border-gray-100 border-dashed">
                  <td className="py-3 font-medium">{item.name}</td>
                  <td className="py-3">{item.quantity}</td>
                  <td className="py-3 text-end" dir="ltr">{item.price.toFixed(2)} JOD</td>
                  <td className="py-3 text-end" dir="ltr">{(item.quantity * item.price).toFixed(2)} JOD</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3} className="py-4 text-end font-bold text-gray-600">{a.print.total}</td>
                <td className="py-4 text-end font-bold text-xl" dir="ltr">{printOrder.total.toFixed(2)} JOD</td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="text-center text-sm text-gray-500 mt-12 pt-8 border-t border-gray-200">
          <p>{a.print.thanks}</p>
        </div>
      </div>
    )}
    </>
  );
}
