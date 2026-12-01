"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Search, ShoppingBag, Heart, User } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { useCart } from "@/lib/cart-context";
import { useWishlist } from "@/lib/wishlist-context";

/**
 * Sticky bottom tab bar — the mobile "native app" navigation layer.
 * Five thumb-reachable destinations, active state driven by the pathname,
 * live badges on Cart and Wishlist, and safe-area padding for notched phones.
 * Hidden from `md` up, where the full header nav takes over.
 */
export function MobileTabBar() {
  const pathname = usePathname();
  const { t } = useLanguage();
  const { cartItemCount } = useCart();
  const { items: wishlistItems } = useWishlist();

  const tabs = [
    { href: "/", label: t.tabs.home, icon: Home, badge: 0 },
    { href: "/search", label: t.tabs.search, icon: Search, badge: 0 },
    { href: "/cart", label: t.tabs.cart, icon: ShoppingBag, badge: cartItemCount },
    { href: "/wishlist", label: t.tabs.wishlist, icon: Heart, badge: wishlistItems.length },
    { href: "/account", label: t.tabs.account, icon: User, badge: 0 },
  ];

  return (
    <nav
      aria-label="Quick access"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border/60 bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      <ul className="mx-auto flex h-16 max-w-lg items-stretch">
        {tabs.map((tab) => {
          const active =
            tab.href === "/" ? pathname === "/" : pathname.startsWith(tab.href);
          return (
            <li key={tab.href} className="relative flex-1">
              {active ? (
                <span
                  aria-hidden
                  className="absolute inset-x-0 top-0 h-0.5 bg-primary"
                />
              ) : null}
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`flex h-full min-h-14 flex-col items-center justify-center gap-1 px-1 transition-colors ${
                  active
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <span className="relative">
                  <tab.icon className="size-5" strokeWidth={active ? 2.4 : 2} />
                  {tab.badge > 0 ? (
                    <span className="absolute -end-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-none text-destructive-foreground">
                      {tab.badge > 99 ? "99+" : tab.badge}
                    </span>
                  ) : null}
                </span>
                <span className="max-w-full truncate text-[11px] font-medium leading-none">
                  {tab.label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
