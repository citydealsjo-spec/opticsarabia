# NazaratJO — Jordan Optics Marketplace

<div dir="rtl">

**نظّارات جو** — السوق الذي يربط كل محل نظارات وتاجر جملة وعميل في الأردن.

</div>

NazaratJO is a bilingual (Arabic RTL / English) marketplace for eyewear in Jordan. Customers discover eyeglasses, sunglasses, and contact lenses from verified opticians; shops manage their catalog and orders; wholesalers reach stores across the kingdom. Checkout supports cash on delivery (with SMS phone verification) and online card payments.

## Features

- **Marketplace** — browse static platform catalog + live shop products, filter by category, add to cart with stock enforcement.
- **Search & browse** — server-rendered `/search` with faceted filtering (category, brand, shop, city, lens type, price, rating, availability), sorting, pagination, Arabic-morphology-aware matching, header autocomplete (`/api/search/suggest`), and SEO-friendly `/category/[slug]` landing pages.
- **Cart & checkout** — multi-shop cart, server-side price/stock validation, one order document per shop, **COD and online card payments**.
- **Online payments (Tap)** — provider-agnostic gateway layer (`lib/payments/`) with a Tap Payments implementation (JOD, hosted checkout — no card data on our servers), HMAC-SHA256 webhook verification, idempotent capture/failure settlement with automatic stock restore, partial/full refunds, and a payment-result landing page. When no gateway is configured the storefront runs COD-only automatically.
- **Phone verification (OTP) for COD** — SMS codes via Twilio (or a console provider in dev), hashed codes, attempt limits, per-phone rate limiting, and single-use signed verification tokens — cutting failed-delivery losses.
- **Vendor money flow** — per-vendor commission configuration, an immutable `ledger_entries` audit trail (card sales credit vendors, COD commission debits, refund reversals), vendor earnings dashboard, and admin-recorded payouts with balance validation.
- **Returns & cancellations (RMA)** — customers request returns/cancellations from their account (14-day policy window, hygiene exceptions documented), vendors/admins approve–reject–refund through a server-authoritative API that executes gateway refunds for card orders, reverses ledger entries, restocks cancelled items, and emails the customer.
- **Legal** — bilingual Terms of Service, Privacy Policy, Returns & Refunds and Shipping policies at `/legal/[slug]`, linked from the footer and checkout, included in the sitemap.
- **Coupons** — platform discount codes (percent/fixed, min subtotal, expiry, usage caps) validated inside the checkout transaction, live preview on the cart, and an admin CRUD dashboard tab.
- **Real product reviews** — verified-purchase-only (a delivered order containing the product), one review per buyer per product, star ratings with aggregate, admin moderation (hide/publish).
- **Wishlist** — per-buyer saved products synced live to Firestore with heart toggles on the product page and search results, managed from the account page.
- **Shipping zones & order tracking** — per-governorate fees (12 Jordanian governorates, admin-editable, per-shop free-shipping thresholds), per-shop-order shipping with a live cart preview, and a bilingual tracking timeline on every order.
- **Product variants** — vendors can list colors/sizes (label AR/EN, price delta, per-variant stock, hex swatch); checkout enforces the selection and decrements variant stock atomically.
- **Public vendor storefronts** — every shop gets a public `/shop/[slug]` page (banner, about, WhatsApp button, its product grid) with SEO metadata, managed from a Storefront tab in the vendor dashboard; storefronts are linked from product pages and the sitemap.
- **Featured products** — admins curate a homepage "Featured" section with a one-click toggle in the dashboard Products tab.
- **Prescription capture** — vendors mark products as "available with prescription lenses"; buyers enter OD/OS SPH/CYL/AXIS (+ optional PD and notes) or choose "send later"; the Rx is validated server-side and carried on the order line for the vendor to fit the lenses.
- **In-app notifications** — header bell with live unread badge for buyers and vendors: new orders, order status changes, order placed, return decisions; owner-only access with rules-verified senders.
- **Contact & FAQ** — bilingual contact form (`/contact`) into a server-only admin inbox (rate-limited, honeypot) and a bilingual FAQ page (`/faq`).
- **Admin analytics** — Metrics tab over the last 90 days of orders: GMV, net sales, order counts, AOV, estimated commission and refunds, status breakdown, a 14-day daily-sales chart, best-selling products and top vendor shops.
- **Stock intelligence** — per-product low-stock thresholds (default 5): the storefront nudges "only N left", the vendor dashboard badges low/out-of-stock products at a glance, and the checkout transaction notifies the vendor the first time a sale crosses the threshold (card orders alert on capture).
- **Address book** — buyers save up to 5 delivery addresses on their profile and fill the checkout form with one click from the cart.
- **Recently viewed & related products** — the product page records per-browser views (localStorage) shown on the homepage, and same-category recommendations ranked by shop/brand/city/availability.
- **Order invoices** — print-ready bilingual invoice page (`/invoice/[orderId]`) for buyers, vendors and admins, with Rx chips, totals and payment method.
- **Structured data** — schema.org JSON-LD: Product + Offer on product pages, BreadcrumbList, Organization and WebSite with SearchAction.
- **WhatsApp support** — floating support bubble and per-product "ask on WhatsApp" deep links.
- **Analytics** — optional GA4 + Meta Pixel with the full ecommerce funnel (view_item → add_to_cart → begin_checkout → purchase), activation purely via env vars.
- **Vendor portal** — email/password or Google sign-in, shop registration wizard, product CRUD with image upload (Firebase Storage) and variants, order management with status updates and bulk actions, returns queue, earnings/payouts view, storefront editor.
- **Admin dashboard** — platform-wide orders and users, role management, CSV export, printable receipts, returns oversight, vendor balances & payout recording, coupon management, review moderation, shipping zone fees, products/featured curation, contact-message inbox, and a 90-day analytics Metrics tab.
- **Buyer accounts** — profile, saved delivery details, address book, order history with tracking timeline and invoices, return/cancellation requests, wishlist.
- **Bilingual** — full Arabic/English UI with RTL/LTR switching and persistence.
- **SEO** — per-product metadata, Open Graph, sitemap (products, categories, storefronts, legal, contact, FAQ), robots, canonical URLs, structured data for site search and products (JSON-LD).

## Tech stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, standalone output), React 19, TypeScript (strict) |
| Styling | Tailwind CSS 4, Base UI, Lucide icons, Tajawal (Arabic) + Geist |
| Backend | Firebase — Auth (Google + Email/Password), Firestore, Storage |
| Server API | Next.js route handlers (`/api/checkout`, `/api/otp`, `/api/payments/*`, `/api/returns/[id]`, `/api/admin/payouts`, `/api/admin/metrics`, `/api/search/suggest`) with Firebase Admin SDK |
| Payments | Tap Payments (JOD) — pluggable gateway (`lib/payments/`) |
| SMS / OTP | Twilio (pluggable `lib/sms.ts`) |
| Email | Resend |
| Tests | Vitest |

## Getting started

**Prerequisites:** Node.js >= 20.9

```bash
npm install
cp .env.example .env.local   # fill in the values (see below)
npm run dev
```

### Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `FIREBASE_SERVICE_ACCOUNT` | **Yes** | Service account key as raw one-line JSON **or** base64 of that JSON (both accepted). Required by checkout, session cookies, welcome emails and every `/api/admin/*` route (role changes, suspension). |
| `FIREBASE_DATABASE_ID` | No | When empty the Admin SDK targets the same Firestore database as the client config. Set only if your project uses a different named database. |
| `RESEND_API_KEY` | No | Resend API key for order confirmation / vendor notification emails. Emails are skipped when unset. |
| `RESEND_FROM` | No | From-address for emails, e.g. `Orders <orders@yourdomain.com>`. Defaults to `orders@resend.dev`. |
| `TAP_SECRET_KEY` | No | Tap Payments secret key (server-side only). Enables card payments; without it the storefront runs COD-only. |
| `PAYMENT_PROVIDER` | No | Defaults to `tap`. |
| `OTP_SECRET` | **Yes in production** | Long random string signing COD phone-verification tokens (`openssl rand -hex 32`). |
| `SMS_PROVIDER` | No | `twilio` (default when Twilio creds exist) or `console` (dev — logs the code server-side). |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_FROM_NUMBER` | No | Twilio credentials for OTP SMS. |
| `DEFAULT_COMMISSION_RATE` | No | Platform commission on vendor sales (default `0.10`). Per-vendor override: `commissionRate` on the vendor's `users/{uid}` doc. |
| `RETURN_WINDOW_DAYS` | No | Days after delivery a customer may request a return (default `14`, max `90`). |
| `NEXT_PUBLIC_GA4_ID` | No | GA4 measurement ID (e.g. `G-XXXXXXX`). Analytics events load only when set. |
| `NEXT_PUBLIC_META_PIXEL_ID` | No | Meta (Facebook) Pixel ID. Fires ViewContent/AddToCart/InitiateCheckout/Purchase. |
| `NEXT_PUBLIC_SUPPORT_WHATSAPP` | No | Support WhatsApp number (e.g. `+962790000000`) for the floating bubble and product inquiry links. |
| `CONTACT_NOTIFY_EMAIL` | No | Inbox email that receives every `/contact` form submission (requires `RESEND_API_KEY`). Messages are always stored in Firestore regardless. |
| `NEXT_PUBLIC_SITE_URL` | No | Canonical site URL (used for SEO, sitemap, share links, payment redirects). Defaults to `https://nazaratjo.vercel.app`. |
| `NEXT_PUBLIC_FIREBASE_*` | No | Override the committed `firebase-applet-config.json` values if you fork this to another Firebase project. |

Client-side Firebase config is committed in `firebase-applet-config.json` — this is normal and safe for Firebase web apps (the keys identify, not authorize; security is enforced by Firestore/Storage rules). Do restrict the API key to your domains in Google Cloud Console.

### Firebase setup (one-time)

**No-terminal option:** the repo ships with a one-click GitHub Actions deploy — see
[`.github/workflows/firebase-deploy.yml`](.github/workflows/firebase-deploy.yml).
Add the service-account JSON as the `FIREBASE_SERVICE_ACCOUNT` repository secret, then press
*Run workflow* on the **Actions** tab. It runs the same deploy as the terminal commands below.

1. Create a Firebase project, enable **Authentication** → Google **and** Email/Password providers, and add your domain (and `localhost`) to *Authorized domains*.
2. Deploy security rules and indexes:
   ```bash
   npm i -g firebase-tools
   firebase deploy --only firestore:rules,firestore:indexes,storage
   ```
   `firebase.json` declares all three files (`firestore.rules`, `firestore.indexes.json`, `storage.rules` — all in the repo root). The composite indexes are required by the vendor order query and the buyer order-history query — without them the order lists fail with a `failed-precondition` error.
3. Grant admin access: create a document `admins/{uid}` for each administrator (uid = Firebase Auth user id). This bootstraps the first super-admin; after that, admins can grant/revoke admin rights for any user from the admin dashboard (Users tab), which writes the same registry server-side.
4. Create a **service account** (Project settings → Service accounts → Generate new private key) and put the JSON into `FIREBASE_SERVICE_ACCOUNT` in your hosting environment.

   **Reading admin-dashboard errors:** every `/api/admin/*` route answers with a
   precise JSON error. "Server is not configured (FIREBASE_SERVICE_ACCOUNT)." means
   the hosting environment is missing that key. If the dashboard reports the server
   returned an HTML page instead of JSON, the site is being served statically —
   deploy it as a Next.js **server** (`output: "standalone"`, Firebase App Hosting,
   or any Node host) so the `/api/*` routes actually exist.

### Roles & registration (who signs in where)

| Role | Registers at | Lands on | Controls |
| --- | --- | --- | --- |
| Customer (`buyer`) | `/account` (email+password or Google) | `/account` | Orders, addresses, wishlist, returns |
| Optics shop (`shop`) | `/vendor/register` → "Optics Shop Owner" | `/vendor/dashboard` | Products, orders, storefront, returns, earnings |
| Wholesaler (`wholesaler`) | `/vendor/register` → "Wholesaler" | `/vendor/dashboard` (Wholesale badge) | Same vendor tooling, bulk-supplier account type |
| Platform admin | `admins/{uid}` doc in the console, or granted by another admin | `/admin/dashboard` | All orders, users (roles + suspend/reactivate), products, coupons, payouts, reviews, metrics, messages |

Suspension is enforced at checkout (`/api/checkout` returns 403 for suspended buyers), by the Firestore rules (suspended vendors lose all product/storefront/order write access and cannot self-upgrade) and flagged with a banner on the vendor dashboard.

**Identity model.** Admin = a document in `admins/{uid}` (the only source of admin identity; `users.role` is merely a mirror). Customer/vendor = `users/{uid}.role`. Clients can self-register only as `buyer`, `shop` or `wholesaler`; `admin`, `status` and `commissionRate` can never be written from the browser. An existing customer can open a shop from `/vendor/register` (sign in with their password in step 2 and their account is upgraded in place). Routing after any sign-in (`/account`, `/vendor/login`, `/vendor/register`): admin → `/admin/dashboard`, shop/wholesaler → `/vendor/dashboard`, customer → `/account`. Shared logic lives in `lib/roles.ts` (pure, tested) and `lib/auth-service.ts` (`resolveAccess`, `becomeVendor`).

### Scripts

```bash
npm run dev        # development server on port 3000
npm run build      # production build
npm start          # serve the production build
npm run lint       # ESLint
npm run typecheck  # TypeScript, no emit
npm test           # Vitest unit tests
```

## Deployment

### Vercel

Import the repo, set the environment variables above, deploy. `output: "standalone"` is compatible with Vercel.

### Docker

```bash
docker build -t nazaratjo .
docker run -p 3000:3000 --env-file .env.local nazaratjo
```

## Project structure

```
app/                  # App Router pages + API routes
  api/checkout/       # server-side checkout (Admin SDK, transactional)
  product/[id]/       # product detail (server metadata + client UI)
  vendor/             # login, register, dashboard
  admin/              # admin dashboard
components/           # landing sections + shared UI
lib/                  # firebase, i18n, cart, checkout schema, catalog data
scripts/seed/         # one-off codegen scripts used to build the catalog (dev only)
tests/                # Vitest unit tests
firestore.rules       # Firestore security rules (deploy!)
firestore.indexes.json# Required composite indexes (deploy!)
storage.rules         # Storage security rules (deploy!)
```

## Security model

- Order creation happens **only** on the server (`/api/checkout`) via the Admin SDK inside a Firestore transaction: prices are re-read from the database, stock is validated and decremented atomically, and client-sent prices/names are discarded.
- Firestore rules deny order writes from clients entirely; products are publicly readable but only writable by their owning shop; users can only read their own profile (admins excepted).
- Admins are defined by `admins/{uid}` documents — no hardcoded emails, no self-promotion to admin.
- Checkout input is validated with zod, rate-limited per IP, and all values interpolated into emails are HTML-escaped.
- Storage uploads are constrained per-user path, file type, and size.

## Pre-launch checklist

- [ ] Confirm rights to use the seed catalog data/images (`jeepoo.com` WooCommerce export) or replace them.
- [ ] Restrict the Firebase web API key to your production domains.
- [ ] Set `NEXT_PUBLIC_SITE_URL` to the real domain.
- [ ] Deploy rules + indexes (`firebase deploy ...`, or the Actions workflow above).
- [ ] Create `admins/{uid}` docs and verify admin dashboard access.
- [ ] Set `FIREBASE_SERVICE_ACCOUNT` and `RESEND_API_KEY` in the hosting environment and place a test order end-to-end.
- [ ] Review the default shipping fees in the admin **Shipping** tab (defaults: Amman 2.5 JOD → Aqaba 4.5 JOD) and set per-zone free-shipping thresholds if wanted.
- [ ] Create your first coupon in the admin **Coupons** tab (codes are stored at `coupons/{CODE}`).
- [ ] Optionally set `NEXT_PUBLIC_GA4_ID`, `NEXT_PUBLIC_META_PIXEL_ID`, `NEXT_PUBLIC_SUPPORT_WHATSAPP`.
- [ ] Consider Upstash Redis-backed rate limiting if you scale beyond one server instance.

## License

All rights reserved (add a license before open-sourcing).
