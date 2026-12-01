"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Glasses,
  Menu,
  X,
  Languages,
  ShoppingBag,
  Heart,
  User,
  ChevronRight,
  UserRoundPlus,
  LayoutDashboard,
  Store,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/i18n";
import { useCart } from "@/lib/cart-context";
import { HeaderSearch } from "@/components/search/header-search";
import { NotificationsBell } from "@/components/notifications-bell";

/** Section links live on the home page — make them route there from anywhere. */
function sectionHref(href: string) {
  return href.startsWith("#") ? `/${href}` : href;
}

/** Wordmark matching the mockup: Arabic name over the latin brand. */
function BrandLogo({ compact = false }: { compact?: boolean }) {
  const { lang } = useLanguage();
  return (
    <span className="flex items-center gap-2">
      <span className="flex size-10 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
        <Glasses className="size-6" />
      </span>
      <span className={`flex flex-col leading-none ${compact ? "gap-0.5" : "gap-1"}`}>
        <span className="text-xl font-extrabold tracking-tight text-brand-deep">
          {lang === "ar" ? "نظارات" : "Nazarat"}
        </span>
        <span className="text-[11px] font-semibold tracking-[0.18em] text-primary">
          NAZARAT JO
        </span>
      </span>
    </span>
  );
}

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const { t, toggle } = useLanguage();
  const { cartItemCount } = useCart();
  const pathname = usePathname();
  const closeRef = useRef<HTMLButtonElement>(null);

  // Drawer hygiene: Escape closes it, and the page behind stops scrolling.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const quickLinks = [
    { href: "/account", label: t.tabs.account, icon: User },
    { href: "/cart", label: t.tabs.cart, icon: ShoppingBag },
    { href: "/wishlist", label: t.tabs.wishlist, icon: Heart },
    { href: "/admin/dashboard", label: "Admin", icon: LayoutDashboard },
    { href: "/vendor/dashboard", label: "Shop", icon: Store },
  ];

  return (
    <>
      <header className="sticky top-0 z-50 border-b border-border/60 bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6 lg:h-[4.25rem] lg:gap-6 lg:px-8">
          <Link href="/" aria-label="NazaratJO" className="shrink-0">
            <BrandLogo />
          </Link>

          <nav className="hidden items-center gap-6 lg:flex">
            {t.header.nav.map((link) => {
              const active = link.href === "/" && pathname === "/";
              return (
                <a
                  key={link.label}
                  href={sectionHref(link.href)}
                  className={`relative pb-1 text-[15px] font-semibold transition-colors ${
                    active
                      ? "text-primary"
                      : "text-foreground/75 hover:text-primary"
                  }`}
                >
                  {link.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-0.5 h-0.5 rounded-full bg-primary"
                    />
                  )}
                </a>
              );
            })}
          </nav>

          <div className="ms-auto flex items-center gap-2 lg:gap-3">
            <HeaderSearch className="hidden w-52 xl:w-64 md:block" />

            <Link
              href="/account"
              className="inline-flex size-10 items-center justify-center rounded-full text-foreground/75 transition-colors hover:text-primary"
              aria-label={t.tabs.account}
            >
              <User className="size-5" />
            </Link>
            <Link
              href="/cart"
              className="relative inline-flex size-10 items-center justify-center rounded-full text-foreground/75 transition-colors hover:text-primary"
              aria-label={t.tabs.cart}
            >
              <ShoppingBag className="size-5" />
              {cartItemCount > 0 && (
                <span className="absolute -top-0.5 end-0.5 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold leading-4 text-primary-foreground">
                  {cartItemCount}
                </span>
              )}
            </Link>

            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="inline-flex size-10 items-center justify-center rounded-full text-foreground lg:hidden"
              aria-label="Toggle menu"
              aria-expanded={open}
            >
              {open ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile drawer: a sibling of the header, not a child — the header's
          backdrop-blur would otherwise become the containing block for this
          fixed element and collapse the panel to the header's height.
          Slides in from the inline-start edge (right in RTL, left in LTR)
          with a scrim, Escape-to-close and a scroll lock behind it. */}
      <div
        className={`fixed inset-0 z-[70] overflow-hidden lg:hidden ${
          open ? "pointer-events-auto" : "pointer-events-none"
        }`}
        aria-hidden={!open}
      >
        <div
          onClick={() => setOpen(false)}
          className={`absolute inset-0 bg-foreground/40 backdrop-blur-[2px] transition-opacity duration-300 ${
            open ? "opacity-100" : "opacity-0"
          }`}
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
          className={`absolute inset-y-0 start-0 flex w-[86%] max-w-xs flex-col bg-background shadow-2xl transition-transform duration-300 ease-out ${
            open ? "translate-x-0" : "ltr:-translate-x-full rtl:translate-x-full"
          }`}
        >
          <div className="flex h-16 shrink-0 items-center justify-between border-b border-border/60 px-4">
            <Link href="/" onClick={() => setOpen(false)} aria-label="NazaratJO">
              <BrandLogo compact />
            </Link>
            <button
              ref={closeRef}
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close menu"
              className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="size-5" />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4">
            <HeaderSearch />

            <nav className="mt-4 flex flex-col gap-1">
              {t.header.nav.map((link) => (
                <a
                  key={link.label}
                  href={sectionHref(link.href)}
                  onClick={() => setOpen(false)}
                  className="flex min-h-11 items-center justify-between rounded-xl px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                >
                  {link.label}
                  <ChevronRight className="size-4 text-muted-foreground rtl:rotate-180" />
                </a>
              ))}
            </nav>

            <div className="my-4 h-px bg-border/60" />

            <nav className="flex flex-col gap-1">
              {quickLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <link.icon className="size-4 text-primary" />
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>

          <div className="shrink-0 border-t border-border/60 px-3 py-3">
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={toggle} className="flex-1">
                <Languages className="size-4" />
                {t.header.toggle}
              </Button>
              <NotificationsBell />
              <Link href="/vendor/register" onClick={() => setOpen(false)} className="flex-1">
                <Button size="sm" className="w-full font-bold">
                  <UserRoundPlus className="size-4" />
                  {t.header.join}
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
