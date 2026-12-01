"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Glasses } from "lucide-react";
import { useLanguage } from "@/lib/i18n";

/* Brand marks — lucide-react no longer ships social icons, so the three
   mockup social buttons use minimal inline SVGs instead. */
function FacebookIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
    </svg>
  );
}

function InstagramIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className={className} aria-hidden="true">
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
      <circle cx="12" cy="12" r="4.25" />
      <circle cx="17.4" cy="6.6" r="0.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

function YoutubeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M23.5 6.19a3.02 3.02 0 0 0-2.12-2.14C19.5 3.55 12 3.55 12 3.55s-7.5 0-9.38.5A3.02 3.02 0 0 0 .5 6.19 31.6 31.6 0 0 0 0 12a31.6 31.6 0 0 0 .5 5.81 3.02 3.02 0 0 0 2.12 2.14c1.88.5 9.38.5 9.38.5s7.5 0 9.38-.5a3.02 3.02 0 0 0 2.12-2.14A31.6 31.6 0 0 0 24 12a31.6 31.6 0 0 0-.5-5.81zM9.55 15.57V8.43L15.73 12l-6.18 3.57z" />
    </svg>
  );
}

const socials = [
  { Icon: FacebookIcon, label: "Facebook", href: "#" },
  { Icon: InstagramIcon, label: "Instagram", href: "#" },
  { Icon: YoutubeIcon, label: "YouTube", href: "#" },
];

export function CtaFooter() {
  const { t } = useLanguage();

  return (
    <>
      {/* Final CTA — Amman skyline strip with eyebrow, copy and one button */}
      <section id="cta" className="relative isolate overflow-hidden">
        <div className="absolute inset-0 -z-10">
          <Image
            src="/home-skyline.png"
            alt=""
            fill
            sizes="100vw"
            className="object-cover object-bottom opacity-90"
          />
          <div className="absolute inset-0 bg-background/55" />
          <div className="absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-background to-transparent" />
        </div>
        <div className="mx-auto max-w-7xl px-4 py-16 text-center sm:px-6 lg:px-8 lg:py-20">
          <p className="flex items-center justify-center gap-3 text-sm font-semibold text-brand-gold">
            <span aria-hidden="true" className="h-px w-8 bg-brand-gold/80" />
            {t.cta.skylineEyebrow}
            <span aria-hidden="true" className="h-px w-8 bg-brand-gold/80" />
          </p>
          <h2 className="mx-auto mt-3 max-w-2xl text-balance text-2xl font-extrabold tracking-tight text-brand-deep sm:text-3xl">
            {t.cta.skylineTitle}
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-pretty text-sm text-foreground/70 sm:text-base">
            {t.cta.skylineDesc}
          </p>
          <div className="mt-7">
            <Link
              href="/vendor/register"
              className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-9 text-base font-bold text-primary-foreground shadow-xl shadow-primary/30 transition-all hover:bg-primary/90"
            >
              {t.cta.joinBtn}
              <ArrowLeft className="size-5 rtl:rotate-180" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* Footer — deep teal: logo, link row, socials; copyright at the end edge */}
      <footer className="bg-brand-deep">
        <div className="mx-auto max-w-7xl px-4 py-9 sm:px-6 lg:px-8">
          <div className="flex flex-col items-center justify-between gap-7 lg:flex-row">
            <Link href="/" aria-label="NazaratJO" className="flex items-center gap-2.5">
              <span className="flex size-11 items-center justify-center rounded-2xl bg-white/10">
                <Glasses className="size-6 text-white" />
              </span>
              <span className="flex flex-col gap-1 leading-none">
                <span className="text-xl font-extrabold tracking-tight text-white">
                  {t.brandShort}
                </span>
                <span className="text-[11px] font-semibold tracking-[0.18em] text-white/60">
                  NAZARAT JO
                </span>
              </span>
            </Link>

            <nav className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
              {t.footer.links.map((link) => (
                <Link
                  key={link.label}
                  href={link.href}
                  className="text-sm font-medium text-white/75 transition-colors hover:text-white"
                >
                  {link.label}
                </Link>
              ))}
            </nav>

            <div className="flex items-center gap-2.5">
              {socials.map(({ Icon, label, href }) => (
                <a
                  key={label}
                  href={href}
                  aria-label={label}
                  className="inline-flex size-10 items-center justify-center rounded-full border border-white/25 text-white transition-colors hover:bg-white/15"
                >
                  <Icon className="size-4.5" />
                </a>
              ))}
            </div>
          </div>

          <div className="mt-8 flex justify-end border-t border-white/10 pt-4 max-lg:justify-center">
            <p className="text-sm text-white/60">
              © {new Date().getFullYear()} {t.brandShort}. {t.footer.rights}
            </p>
          </div>
        </div>
      </footer>
    </>
  );
}
