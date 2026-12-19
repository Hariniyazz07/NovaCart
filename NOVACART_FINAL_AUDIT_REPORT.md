# NovaCart — Final Professional QA, Security & Demo Readiness Audit Report

**Audit date:** 19 December 2026  
**Repository:** `https://github.com/Hariniyazz07/NovaCart`  
**Audited commit:** `cb60f35207d60c5b2c3ebf52d7a9370d157b68b7` (`main`, synced with `origin/main`, clean working tree)  
**Audit mode:** **Read-only / Audit-first** — zero application code, config, database, environment, or deployment files were modified.  
**Scope reminder:** NovaCart is an **educational college demonstration project**, not a real commercial business. Razorpay remains strictly in **Test Mode**.

---

## 1. Executive Summary

NovaCart is a well-engineered, visually cohesive full-stack e-commerce demonstration platform with strong foundational security practices, comprehensive automated test coverage, and zero visual/responsive defects across the 80 tested viewport × route renders.

### Overall Verdict: **Demo-Ready with Minor Polish Recommended**

- **Build & Test Baseline:** All baseline checks pass with exit code `0` — backend TypeScript build, isolated test DB safety guard, frontend ESLint (`0` errors, `0` warnings), frontend production build (`1.30s`), and **66/66 Playwright E2E tests** (`18.0s`).
- **Dependency Hygiene:** `npm audit --omit=dev` reports **`0` known vulnerabilities** in both backend and frontend production dependency trees.
- **Visual & Responsive Quality:** **0 horizontal overflows, 0 broken images, 0 console errors, and 0 page errors** across all **20 routes × 4 viewports** (`1440×900`, `1366×768`, `768×1024`, `390×844`).
- **Key Remaining Findings:** No Critical or High severity vulnerabilities were discovered. The audit identified **4 Medium** issues (broken skip-to-content target on non-home routes, `.primary-button` WCAG AA contrast `4.23:1`, missing API rate limiting on auth/payment routes, and missing modal focus trap/restore in admin modals) and several **Low / Informational** improvements (Vercel security headers, `/order-success` refresh recovery, missing `<main>` landmarks on `/cart`/`/login`/`/register`, heading skips, backend `originalPrice > price` check, SEO metadata, code-splitting, and documentation screenshots).

> **Note:** No software system can be guaranteed completely secure. This audit reflects static inspection, dependency auditing, automated E2E testing against an isolated local test database, and safe read-only checks.

---

## 2. Project Architecture

```mermaid
flowchart LR
    U[Browser / Client] -->|HTTPS SPA| V[Vercel Static Hosting<br/>React 19 + Vite 8 + TS]
    V -->|REST JSON + Bearer JWT| R[Render Web Service<br/>Express 5 + TS + Prisma 6]
    R -->|MySQL TLS| DB[(TiDB Cloud<br/>MySQL-compatible)]
    V -->|Checkout Modal JS| RP[Razorpay Test Mode]
    R -->|Orders API + Webhooks| RP
```

### Layer Breakdown

| Layer | Technology & Structure | Key Files |
|---|---|---|
| **Frontend** | React 19, TypeScript ~6.0, Vite 8, React Router 7, Lucide Icons, custom CSS | `app/frontend/src/App.tsx`, `services/api.ts`, `context/{Auth,Cart,Order}Context.tsx`, `pages/*.tsx`, `components/*.tsx` |
| **Backend** | Node.js (v26.15.1 locally), Express 5, TypeScript 7, Prisma 6.19.x, `bcryptjs`, `jsonwebtoken`, `razorpay` | `app/backend/src/server.ts`, `loadEnvironment.ts`, `middleware/authMiddleware.ts`, `safeErrorDiagnostics.ts`, `routes/{auth,product,cart,order,payment,admin}Routes.ts` |
| **Database** | TiDB Cloud (production) / MySQL 8.0 `novacart_test_db` (local isolated test DB) | `app/backend/prisma/schema.prisma` (9 models/tables: `User`, `Product`, `Cart`, `CartItem`, `Order`, `Payment`, `RazorpayWebhookEvent`, `OrderItem`, plus Prisma migrations) |
| **Authentication** | Stateless JWT (`HS256` pinned, `7d` expiry), `bcryptjs` cost `12`, frontend `401` auto-logout handler | `authRoutes.ts`, `authMiddleware.ts`, `AuthContext.tsx`, `api.ts` |
| **Payments** | Razorpay **Test Mode only** — server-calculated totals, HMAC-SHA256 `timingSafeEqual` verification, webhook idempotency (`RazorpayWebhookEvent`), scheduled 60s expiry cleanup | `paymentRoutes.ts`, `Checkout.tsx`, `OrderSuccess.tsx` |
| **Deployment** | Frontend: Vercel (`https://nova-cart-jade.vercel.app`) · Backend: Render (`https://novacart-backend-nab7.onrender.com`) | `app/frontend/vercel.json`, `app/backend/package.json` |

### Maintainability & Structure Observations

| Observation | Exact Location(s) | Impact |
|---|---|---|
| Large monolithic route/page files | `adminRoutes.ts` (1,579 lines), `paymentRoutes.ts` (887 lines), `AdminProducts.tsx` (886 lines), `App.tsx` (822 lines), `api.ts` (808 lines), `Admin.tsx` (751 lines), `AdminOrders.tsx` (751 lines), `AdminCustomers.tsx` (604 lines) | Harder to maintain/review; no runtime defect |
| Duplicated admin sidebar markup | `Admin.tsx:360`, `AdminCustomers.tsx:246`, `AdminOrders.tsx:318`, `AdminProducts.tsx:333` | Updating nav links requires editing 4 files; also includes muted placeholder `"Payments — Soon"` |
| Unused Vite starter assets | `app/frontend/src/assets/hero.png` (13,057 B), `react.svg` (4,126 B), `vite.svg` (8,709 B) | Repo clutter (not bundled unless imported) |
| Unused static sample product array | `app/frontend/src/data/products.ts` (lines 16–116) | Dead sample data alongside `export interface Product` |
| Empty root lockfile & outdated agent memo | `package-lock.json` (root, 6 lines, empty `"packages": {}`), `.bolt/memory.md` | Confuses contributors; `.bolt/memory.md` describes pre-fix Razorpay issues |

---

## 3. Functional QA Results

All functional checks combine automated Playwright E2E tests (against isolated `novacart_test_db`), Chromium visual/interactive checks (against local `vite preview` with mocked APIs), and static source verification.

| Area | Journey / Behaviour | Status | Evidence |
|---|---|---|---|
| **Homepage** | Loads, hero, search, category pills, price filter, sort, footer, links, mobile menu | **PASS** | `smoke.spec.ts`, `hardening.spec.ts`, Chromium 4-viewport QA (`0` errors, `0` overflows, `0` broken images) |
| **Product Catalogue** | Listing, filtering (`search`, `category`, `minPrice`, `maxPrice`, `sort`), invalid ID `400`, empty state | **PASS** | `hardening.spec.ts` #3 & #7, `productRoutes.ts:9–120` |
| **Product Details** | Route `/products/:id`, stock badges, qty cap, invalid ID error view | **PASS** | `hardening.spec.ts` #7, Chromium QA on `/products/1`, `/products/2`, `/products/abc` |
| **Authentication** | Registration validation, duplicate email (case-insensitive), bcrypt hash, role injection blocked, HS256 JWT, `/api/auth/me`, wrong password generic error, expired JWT auto-logout + notice | **PASS** | `auth.spec.ts` (12/12), `security.spec.ts`, `hardening.spec.ts` #1 & #5 |
| **Shopping Cart** | Customer isolation, add/update/remove, out-of-stock rejection, guest `localStorage` persistence | **PASS (minor note)** | `cart.spec.ts`; minor check-then-write race in `cartRoutes.ts:232–264` (bounded by transactional checkout check) |
| **Checkout** | Delivery validation (client + server max-length caps), Indian phone/pincode validation, server-side totals, double-submit guard (`isPlacingOrder` check in `Checkout.tsx:110` & button `disabled` line 391), Test Mode banner | **PASS** | `hardening.spec.ts` #2, `paymentRoutes.ts:57–86`, `Checkout.tsx:104–395` |
| **Razorpay Test Mode** | Server key trimming, non-`rzp_test_` warning, constant-time HMAC-SHA256 `timingSafeEqual`, invalid signature rejected, duplicate webhook idempotency, direct order creation disabled (`410`), order ownership check | **PASS** | `payment.spec.ts` (8/8), `paymentRoutes.ts:18–120` |
| **Order History** | Lists only logged-in user's orders (`where: { userId: req.userId! }` in `orderRoutes.ts:34`), status & payment status badges, omits sensitive fields | **PASS** | `orderRoutes.ts:11–54`, Chromium QA `/orders` |
| **Order Confirmation** | Shows confirmation only when `paymentStatus === 'CAPTURED'`; handles cancelled-after-capture edge case | **PASS with UX gap** | `OrderSuccess.tsx:8–60`: relies solely on `location.state?.order`; refreshing `/order-success` loses order state and shows *"Payment confirmation pending"* |
| **Admin Dashboard** | Unauthenticated `401`, customer `403`, admin `200` across dashboard/products/orders/customers; product CRUD, stock editing (`onBlur` skip unchanged), modal Escape close | **PASS with minor gaps** | `admin.spec.ts`, `security.spec.ts`; `adminRoutes.ts:383–399` lacks `originalPrice > price` server check; modal lacks focus trap/return |
| **Information Pages** | All 6 routes (`/about`, `/contact`, `/privacy-policy`, `/terms`, `/shipping-policy`, `/refund-policy`) + 404 fallback | **PASS** | `hardening.spec.ts` #7, Chromium 4-viewport QA |

---

## 4. UI/UX Findings

### Measured Visual & Responsive Matrix (`audit-deep-qa.cjs`, `vite preview` + mocked API)

| Viewport | Routes Tested | Horizontal Overflows | Broken Images | Console Errors | Page Errors |
|---|---:|---:|---:|---:|---:|
| Desktop (`1440×900`) | 20 | 0 | 0 | 0 | 0 |
| Laptop (`1366×768`) | 20 | 0 | 0 | 0 | 0 |
| Tablet (`768×1024`) | 20 | 0 | 0 | 0 | 0 |
| Mobile (`390×844`) | 20 | 0 | 0 | 0 | 0 |

- **Mobile drawer:** Opens cleanly and closes on `Escape` (`drawerOpen: true`, `drawerEscClosed: true`).
- **Visual design consistency:** Dark premium charcoal/black palette with violet accents, clean card layouts, consistent spacing, and clear Test Mode disclaimer banner.

### Specific UI/UX Polish Gaps

1. **Refresh loses `/order-success` details** (`app/frontend/src/pages/OrderSuccess.tsx:9`): Using `location.state?.order` without a URL param or `sessionStorage` fallback causes a hard refresh to display *"Payment confirmation pending"* even immediately after capture.
2. **Dead placeholder item in Admin sidebar** (`Admin.tsx:360`, `AdminCustomers.tsx:246`, `AdminOrders.tsx:318`, `AdminProducts.tsx:333`): Muted `"Payments — Soon"` label can confuse evaluators asking why it is non-interactive.
3. **No live payment test confirmation card in README screenshots**: README Screenshots section contains placeholder text rather than captured visuals.

---

## 5. Accessibility Findings (WCAG 2.2 AA Practical Check)

### What Passed
- `<html lang="en">` and clean UTF-8 `<title>` (`NovaCart — Modern E-Commerce Demo`).
- Zero missing `alt` attributes and zero unlabeled form controls across all 20 Desktop routes.
- Global `:focus-visible`, `prefers-reduced-motion`, `Escape` dismissal for mobile drawer & admin modals, `aria-expanded` / `aria-controls` on admin bell panel, and `role="alert"` across auth, checkout, orders, product details, and admin error banners.
- Decorative adjacent thumbnails on `/orders`, `/admin`, and `/admin/products` correctly use `alt=""` (informational, not a defect).

### Contrast Measurements (Homepage, Desktop)

| Element | Foreground | Effective Background | Size | Ratio | WCAG 2.2 AA |
|---|---|---|---|---:|---|
| Nav link | `rgb(255, 255, 255)` | `rgba(9, 9, 13, 0.9)` | `13px` | **19.88:1** | PASS |
| Hero `<h1>` | `rgb(245, 245, 247)` | `rgb(9, 9, 13)` | `76px` | **18.26:1** | PASS |
| Footer link | `rgb(245, 245, 247)` | `rgb(9, 9, 13)` | `25px` | **18.26:1** | PASS |
| Hero `<p>` | `rgb(150, 149, 163)` | `rgb(9, 9, 13)` | `14px` | **6.74:1** | PASS |
| Muted footer `<p>` | `rgb(146, 144, 159)` | `rgb(9, 9, 13)` | `12px` | **6.35:1** | PASS |
| **Primary button (`.primary-button`)** | **`rgb(255, 255, 255)`** | **`rgb(139, 92, 246)` (`#8b5cf6`)** | **`12px`** | **4.23:1** | **FAIL** (needs `4.5:1`) |

> Verified alternative: `#ffffff` on `#7c3aed` = **5.70:1** (PASS AA); `#6d28d9` = **7.10:1** (PASS AAA).

### Concrete Accessibility Defects

| ID | Defect | Severity | Affected Files / Routes | Measured Evidence |
|---|---|---|---|---|
| **A11Y-1** | **Skip-link target `#main-content` missing on non-home routes** | **Medium** | `app/frontend/src/App.tsx:266, 524` (all non-`/` routes) | `Select-String` confirms `id="main-content"` appears **only** on `App.tsx:524` (homepage); clicking skip-to-content on `/cart`, `/login`, `/register`, `/products/:id`, `/checkout`, `/orders`, `/admin*`, info pages, and 404 does nothing |
| **A11Y-2** | **`.primary-button` contrast ratio below AA (`4.23:1 < 4.5:1`)** | **Medium** | `app/frontend/src/index.css` / button CSS (used sitewide) | Computed `fg=rgb(255,255,255)`, `bg=rgb(139,92,246)`, `size=12px` → `4.23:1` |
| **A11Y-3** | **Admin product modal lacks initial focus & focus restoration** | **Medium** | `app/frontend/src/pages/AdminProducts.tsx:633–662` (and same modal pattern in `AdminOrders`/`AdminCustomers`) | `MODAL_A11Y`: `{"modalVisible":true,"activeInsideModal":false,"modalClosed":true,"focusReturnedToAdd":false}` |
| **A11Y-4** | **Missing `<main>` semantic landmark** | **Low** | `Cart.tsx:39`, `Login.tsx`, `Register.tsx`, `OrderSuccess.tsx:20,43` | Flagged on `/cart`, `/login`, `/register` by Chromium audit; `OrderSuccess.tsx` uses `<div>` in pending/cancelled branches (line 63 uses `<main>`) |
| **A11Y-5** | **Heading-level skips (`h1 → h3`)** | **Low** | `/products/abc`, `/cart`, `/login`, `/register`, `/does-not-exist` | Footer headings (`<h3>Explore`) and cart item titles (`<h3>`) follow `<h1>` without an intervening `<h2>` |

---

## 6. Security Findings

### Security Strengths Verified
- **Password hashing:** `bcryptjs` with salt rounds `12` (`authRoutes.ts:80`); `passwordHash` omitted from API responses.
- **JWT hardening:** Algorithm pinned to `HS256`, blank/trimmed token rejection, `userId <= 0` rejected, frontend `401` auto-logout.
- **RBAC & IDOR protection:** `/api/admin/*` protected by `protect, requireAdmin` (`adminRoutes.ts:13`); `/api/orders` scoped by `where: { userId: req.userId! }` (`orderRoutes.ts:34`); registration forces `role: 'CUSTOMER'` (`authRoutes.ts:87`).
- **Payment integrity:** Server-side totals, constant-time `timingSafeEqual` HMAC-SHA256 verification (`paymentRoutes.ts:18–32`), webhook event deduplication (`RazorpayWebhookEvent`), direct `POST /api/orders` disabled (`410`).
- **Backend HTTP headers & limits:** `X-Powered-By` disabled, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Resource-Policy: cross-origin`, `express.json({ limit: '100kb' })`, webhook raw body `256kb`, redacted `getSafeErrorDiagnostics`.
- **SQL injection:** Parameterized Prisma ORM queries throughout; `/api/health` uses tagged template ``prisma.$queryRaw`SELECT 1` ``.
- **Production dependency audit:** `0` vulnerabilities (backend & frontend).
- **Secrets hygiene:** `.env` and `.env.test` untracked/gitignored; `.env.example` templates contain placeholders only.

### Detailed Security Findings

#### SEC-1: No Rate Limiting on Authentication or Payment Endpoints
- **Affected files/endpoints:** `app/backend/src/routes/authRoutes.ts` (`POST /api/auth/login`, `POST /api/auth/register`), `app/backend/src/routes/paymentRoutes.ts` (`POST /api/payments/order`, `POST /api/payments/verify`)
- **Severity:** **Medium**
- **Why it matters:** Without throttling, automated scripts could attempt credential stuffing, spam account creation, or exhaust Razorpay order-creation quotas.
- **Safe verification method:** Code inspection of `server.ts` and route middleware confirms no rate-limiter middleware is registered (no high-volume probing was executed).
- **Recommended remediation:** Add per-IP (and per-account for login) rate limiting (e.g., `express-rate-limit` on `/api/auth` and `/api/payments`, with relaxed limits for `NODE_ENV === 'test'`). Note: requires user approval before installing any new package.

#### SEC-2: Missing Security Headers on Vercel Frontend Responses
- **Affected file / endpoint:** `app/frontend/vercel.json` (`https://nova-cart-jade.vercel.app`)
- **Severity:** **Low**
- **Why it matters:** Live Vercel response (`200`, `475ms`) omits `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: strict-origin-when-cross-origin` (unlike the Render backend, which sends them). Clickjacking and MIME-sniffing protections should also cover the SPA HTML.
- **Safe verification method:** Single read-only HTTP `GET` header check against `https://nova-cart-jade.vercel.app`.
- **Recommended remediation:** Add a `"headers"` block in `app/frontend/vercel.json` setting `X-Content-Type-Options`, `X-Frame-Options`, and `Referrer-Policy` for `/(.*)`.

#### SEC-3: Password Policy Minimum Is 6 Characters
- **Affected file / endpoint:** `app/backend/src/routes/authRoutes.ts:56` (`POST /api/auth/register`)
- **Severity:** **Low**
- **Why it matters:** While acceptable for an educational demo, 6-character passwords fall short of modern guidance (8+ characters, ideally checking common passwords).
- **Safe verification method:** Static inspection of `authRoutes.ts:56` and `auth.spec.ts:59`.
- **Recommended remediation:** Raise minimum length to `8` (and update `auth.spec.ts` test #2 and Register form `minLength` to match).

#### SEC-4: Non-Test Razorpay Key Only Warns Instead of Failing Closed
- **Affected file / endpoint:** `app/backend/src/routes/paymentRoutes.ts:50–52` (`getRazorpay()`)
- **Severity:** **Low**
- **Why it matters:** If a live key (`rzp_live_...`) were ever accidentally placed in environment variables, the server logs a warning and proceeds rather than refusing to process payments.
- **Safe verification method:** Static inspection of `paymentRoutes.ts:50–52`.
- **Recommended remediation:** For a strictly educational demo, optionally throw an error when `!keyId.trim().startsWith('rzp_test_')` unless an explicit opt-in flag is set.

#### SEC-5: Backend `validateProductInput` Does Not Enforce `originalPrice > price`
- **Affected file / endpoint:** `app/backend/src/routes/adminRoutes.ts:383–399` (`POST/PATCH /api/admin/products`)
- **Severity:** **Low**
- **Why it matters:** Frontend `AdminProducts.tsx` validates `originalPrice > price`, but direct admin API requests can save `originalPrice <= price`. Low impact since only admins can call this endpoint and storefront guards discount math.
- **Safe verification method:** Static inspection of `validateProductInput` in `adminRoutes.ts:328–418`.
- **Recommended remediation:** Validate `originalPrice > effectivePrice` (fetching existing `price` on partial `PATCH` when only `originalPrice` is supplied).

#### SEC-6: Minor Check-Then-Write Stock Race on Cart `PATCH`
- **Affected file / endpoint:** `app/backend/src/routes/cartRoutes.ts:232–264` (`PATCH /api/cart/items/:productId`)
- **Severity:** **Informational / Low**
- **Why it matters:** Under concurrent stock updates, a cart item quantity could briefly exceed current stock between read and write. Overselling **cannot** occur because checkout re-validates stock transactionally in `paymentRoutes.ts`.
- **Safe verification method:** Static inspection of `cartRoutes.ts:232–264`.
- **Recommended remediation:** Optional transactional check in `cartRoutes.ts` if strict cart-level consistency under heavy concurrency is ever needed.

#### SEC-7: No Content-Security-Policy (CSP) Header & 7-Day Non-Revocable JWTs
- **Affected files:** `app/backend/src/server.ts`, `app/frontend/vercel.json`, `app/backend/src/routes/authRoutes.ts:18`
- **Severity:** **Informational**
- **Why it matters:** CSP provides defense-in-depth against XSS (must explicitly allow `https://checkout.razorpay.com` and Unsplash/Google Fonts origins if added). Stateless `7d` JWTs cannot be revoked server-side before expiry; short-lived access tokens + refresh tokens are standard for production commercial apps.
- **Safe verification method:** Static inspection of `server.ts:40–46` and `authRoutes.ts:18`.
- **Recommended remediation:** Document as production-evolution items in future enhancements (appropriate tradeoff for college demo scope).

---

## 7. Performance Findings (Measured Only)

### Build Bundle Sizes (`vite build`, `1.30s`, `2246` modules)

| Asset | Raw Size | Gzipped Size |
|---|---:|---:|
| `dist/index.html` | `0.70 kB` | `0.42 kB` |
| `dist/assets/index-DVh36iWM.css` | `77.66 kB` | `14.36 kB` |
| `dist/assets/index-DnZa-WBw.js` | `404.24 kB` | `115.00 kB` |

### Local Preview Navigation & Resource Timing (`1440×900`, `vite preview`, mocked API)

| Metric | Measured Value |
|---|---:|
| `DOMContentLoaded` | `333 ms` |
| `load` event | `338 ms` |
| `index-DnZa-WBw.js` transfer (`duration`) | `114,263 B` (`23 ms`) |
| `index-DVh36iWM.css` transfer (`duration`) | `14,608 B` (`11 ms`) |
| Google Fonts `Inter` CSS (`duration`) | `1,079 B` (`265 ms`) |
| Hero Unsplash image (`duration`) | `41,390 B` (`255 ms`) |

### Live Deployment Response Timings (Single Read-Only `GET` Check)

| Endpoint | HTTP Status | Response Time | Body Size |
|---|---:|---:|---:|
| `https://novacart-backend-nab7.onrender.com/api/health` | `200` | `704 ms` | `91 B` |
| `https://novacart-backend-nab7.onrender.com/api/products` | `200` | `234 ms` | `1,895 B` |
| `https://nova-cart-jade.vercel.app` | `200` | `475 ms` | `703 B` |

### Performance Observations
- **No route-level code splitting (`React.lazy`):** All 4 Admin pages are bundled into the single `404.24 kB` JS bundle (`115 kB` gzipped). Fast today, but lazy-loading admin routes would trim initial storefront JS.
- **Database secondary indexes:** `schema.prisma` defines explicit indexes on `CartItem(cartId, productId)` and `Payment(status, expiresAt)` plus unique keys. At large scale, adding `@@index([userId, createdAt])` and `@@index([status])` on `Order` and `@@index([category])` on `Product` would speed filtering/sorting.
- **Render free-tier cold starts:** First hit after inactivity may take noticeably longer than the warm `234–704 ms` measured above (already worth disclosing when presenting live!).
- **External fonts/images:** Google Fonts CSS (`265 ms`) and hero image (`255 ms`) are the largest network contributors locally.

---

## 8. SEO Findings

| Item | Status | Notes |
|---|---|---|
| `<html lang="en">` | **Present** | Verified in `index.html:2` and DOM |
| `<title>` | **Present** | `NovaCart — Modern E-Commerce Demo` (shared across all SPA routes; no per-route `document.title`) |
| `<meta name="description">` | **Present** | Single static description in `index.html:7` |
| Favicon | **Present** | `/favicon.svg` |
| `theme-color` | **Present** | `#09090d` |
| Open Graph (`og:title`, `og:description`, `og:type`, `og:url`) | **Missing** | Needed for clean LinkedIn/WhatsApp/GitHub link previews |
| Twitter Card meta tags | **Missing** | `twitter:card`, `twitter:title`, `twitter:description` |
| Canonical URL | **Missing** | `<link rel="canonical" ...>` |
| `robots.txt` | **Missing** | `app/frontend/public/robots.txt` does not exist |
| `sitemap.xml` | **Missing** | `app/frontend/public/sitemap.xml` does not exist |
| Demo disclaimer honesty | **Strong** | No fabricated address, phone, or commercial claims |

---

## 9. Demo Readiness

### Strengths
- Clearly labeled **Educational Demo / Razorpay Test Mode** throughout homepage, checkout, confirmation, info pages, and README.
- Zero console errors, zero broken images, zero horizontal overflows across desktop, laptop, tablet, and mobile.
- Clean end-to-end architecture with real MySQL/TiDB persistence, RBAC admin panel, and live Vercel + Render deployment.
- Strong README with Mermaid architecture & ER diagrams, API docs, `.env.example` templates, and known limitations.

### Minor Weaknesses to Keep in Mind Before Presenting
- **Render cold start:** Wake `https://novacart-backend-nab7.onrender.com/api/health` 1–2 minutes before starting a live presentation!
- **README screenshots:** Still text placeholders — capturing real Desktop/Mobile/Admin screenshots will significantly elevate GitHub portfolio polish.
- **Avoid refreshing `/order-success` during a live demo** (until `OrderSuccess.tsx` supports reload persistence).
- **Outdated `.bolt/memory.md`:** Consider removing or noting it is historical context if evaluators browse the repo.

### Recommended 5–8 Minute Demo Flow
1. **0:00–1:00 — Introduction & Architecture:** Open the storefront homepage; briefly mention the Mermaid diagram in `README.md` (React/Vite on Vercel → Express/Prisma on Render → TiDB Cloud + Razorpay Test Mode).
2. **1:00–2:15 — Discovery & Product Details:** Search, filter by category/price, sort, open a product page (`/products/:id`), show stock badge & quantity cap.
3. **2:15–3:15 — Guest Cart → Login Merge:** Add an item as a guest, refresh to show `localStorage` persistence, log in to a demo customer account (pre-created), show cart sync.
4. **3:15–5:00 — Checkout & Razorpay Test Mode:** Enter sample delivery details, highlight the Test Mode banner and server-calculated totals, complete a simulated Test Mode payment, land on `/order-success`, then open `/orders` to show payment ID & status.
5. **5:00–6:45 — Role-Protected Admin Panel:** Log in as demo admin, tour `/admin` KPIs & chart, `/admin/products` inline stock update, `/admin/orders` status inspection, and `/admin/customers`.
6. **6:45–7:30 — Security & Testing Wrap-up:** Highlight HS256 JWT + `401` auto-logout, constant-time HMAC webhook verification, `test:guard` DB isolation, and the `66/66` Playwright E2E suite.

---

## 10. Automated Test Results

All checks executed on commit `cb60f35` with **zero source changes**.

| Command / Check | Result | Exit Code | Details |
|---|---|---:|---|
| `git status --short` & `git diff --check` | **PASS** | `0` | Clean working tree, no whitespace errors |
| Backend `npm.cmd run build` (`tsc`) | **PASS** | `0` | Clean TypeScript compilation |
| Backend `npm.cmd run test:guard` | **PASS** | `0` | `Test database safety check passed for novacart_test_db.` |
| Frontend `npm.cmd run lint` (`eslint .`) | **PASS** | `0` | `0` errors, `0` warnings |
| Frontend `npm.cmd run build` (`tsc -b && vite build`) | **PASS** | `0` | `2246` modules, built in `1.30s` |
| Playwright E2E (`npm.cmd test` in `app/`) | **PASS** | `0` | **66 passed (18.0s)**, 0 failed, 0 skipped |
| Production dependency audit (`npm.cmd audit --omit=dev --json`) | **PASS** | `0` | Backend: `0` vulns · Frontend: `0` vulns |
| Chromium 4-viewport visual & a11y audit (`audit-deep-qa.cjs`) | **PASS (with a11y findings logged)** | `0` | 80/80 renders clean (0 overflow, 0 broken images, 0 console/page errors); logged A11Y-1 to A11Y-5 |

---

## 11. Issue Priority Table

| ID | Issue | Severity | Affected Area | Recommended Action |
|---|---|---|---|---|
| **A11Y-1** | Skip-to-content target `#main-content` only exists on `/` | **Medium** | `App.tsx:266,524` & page roots | Ensure every route renders `#main-content` on its primary `<main>` landmark |
| **A11Y-2** | `.primary-button` contrast is `4.23:1` (fails WCAG AA `4.5:1`) | **Medium** | Frontend primary button CSS (`#8b5cf6` → `#7c3aed`) | Darken button fill to `#7c3aed` (`5.70:1`) while keeping hover accent |
| **A11Y-3** | Admin product modal does not focus inside on open or restore focus on close | **Medium** | `AdminProducts.tsx:633–662` (and order/customer modals) | Add focus-in, `Tab` trap, and restore-focus-to-trigger ref on modal close |
| **SEC-1** | No rate limiting on `/api/auth/*` and `/api/payments/*` | **Medium** | `authRoutes.ts`, `paymentRoutes.ts`, `server.ts` | Add rate-limit middleware (with approval for new package) |
| **SEC-2** | Missing security headers on Vercel frontend responses | **Low** | `app/frontend/vercel.json` | Add `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` headers |
| **UX-1** | Refreshing `/order-success` drops `location.state.order` | **Low** | `OrderSuccess.tsx:9` | Persist last confirmed order ID in `sessionStorage` or URL param and refetch from `/api/orders` |
| **A11Y-4** | Missing `<main>` landmark on `/cart`, `/login`, `/register`, pending/cancelled `OrderSuccess` | **Low** | `Cart.tsx`, `Login.tsx`, `Register.tsx`, `OrderSuccess.tsx:20,43` | Replace outer `<div>`/`<section>` with `<main id="main-content">` |
| **A11Y-5** | Heading skips (`h1 → h3`) on 5 routes | **Low** | Footer / `Cart.tsx` | Use `<h2>` for footer column titles or cart list section headings |
| **SEC-3** | Minimum password length is `6` characters | **Low** | `authRoutes.ts:56`, `Register.tsx`, `auth.spec.ts` | Raise minimum to `8` characters and update matching UI/tests |
| **SEC-4** | Non-test Razorpay key only logs warning instead of failing closed | **Low** | `paymentRoutes.ts:50–52` | Optionally reject non-`rzp_test_` keys in demo mode |
| **SEC-5** | Backend product validator does not enforce `originalPrice > price` | **Low** | `adminRoutes.ts:383–399` | Enforce server-side check matching `AdminProducts.tsx` |
| **SEO-1** | Missing Open Graph, Twitter Card, canonical URL, `robots.txt`, `sitemap.xml`, per-route titles | **Low** | `app/frontend/index.html`, `public/` | Add OG/Twitter meta tags, `robots.txt`, and route-aware `document.title` |
| **SEC-6** | Minor check-then-write stock race on cart `PATCH` | **Informational** | `cartRoutes.ts:232–264` | Bounded by checkout transaction; optional transaction wrapper |
| **SEC-7** | No CSP header & 7-day non-revocable JWTs | **Informational** | `server.ts`, `vercel.json`, `authRoutes.ts:18` | Document for production roadmap; keep Razorpay origin allowlist in mind |
| **MNT-1** | Large monolithic files & duplicated admin sidebar (+ `"Payments — Soon"` placeholder) | **Informational** | `adminRoutes.ts`, `Admin*.tsx`, `App.tsx` | Extract shared `AdminSidebar` and remove/clarify placeholder item |
| **MNT-2** | Unused starter assets (`hero.png`, `react.svg`, `vite.svg`), unused `products` array, empty root `package-lock.json`, outdated `.bolt/memory.md` | **Informational** | `src/assets/`, `src/data/products.ts`, repo root | Clean up unused files after approval |
| **DOC-1** | `README.md` Screenshots section still has placeholders | **Informational** | `README.md` | Capture and embed real screenshots of storefront, checkout, and admin |
| **PERF-1** | No `React.lazy` code splitting for Admin routes; no secondary DB indexes on `Order`/`Product` | **Informational** | `App.tsx`, `schema.prisma` | Optional optimization as catalog/traffic grows |

---

## 12. Final Scorecard

| Area | Score | Evidence-Based Reasoning |
|---|---:|---|
| **Functionality** | **9.0 / 10** | Full end-to-end storefront, guest-to-user cart merge, Test Mode payments, order history, RBAC admin, and info pages all work and pass 66/66 E2E tests. Minor deduction for `/order-success` refresh behavior and backend `originalPrice` gap. |
| **UI/UX** | **8.8 / 10** | Cohesive dark violet aesthetic, smooth states (loading/empty/error), clear Test Mode messaging. Deductions for `/order-success` reload state and non-interactive `"Payments — Soon"` label. |
| **Responsiveness** | **9.5 / 10** | Zero horizontal overflows, zero broken images, and zero console/page errors across all 80 renders (20 routes × 4 viewports); mobile drawer opens and closes on `Escape`. |
| **Accessibility** | **7.5 / 10** | Good foundations (`lang`, alt text, labels, `:focus-visible`, reduced-motion, `role="alert"`, Escape). Deductions for broken skip-link target on non-home routes (`A11Y-1`), `.primary-button` `4.23:1` contrast (`A11Y-2`), modal focus trap/restore (`A11Y-3`), `<main>` gaps (`A11Y-4`), and `h1→h3` skips (`A11Y-5`). |
| **Security** | **8.3 / 10** | Solid demo security: bcrypt(12), HS256 JWT, `401` logout, RBAC, IDOR checks, `timingSafeEqual` HMAC, webhook idempotency, redacted logs, `0` prod vulns. Deductions for missing rate limiting (`SEC-1`), missing Vercel headers (`SEC-2`), 6-char password min (`SEC-3`), and no CSP (`SEC-7`). |
| **Performance** | **8.2 / 10** | Fast Vite build (`115 kB` gzipped JS, `14.36 kB` gzipped CSS), `338 ms` local load, `234 ms` warm `/api/products`. Deductions for no route-level code splitting, missing secondary DB indexes, and Render cold starts. |
| **Code Quality** | **7.8 / 10** | Zero TypeScript/ESLint errors or warnings, clean Prisma usage, safe diagnostics. Deductions for monolithic files (`adminRoutes.ts` 1,579 lines), duplicated admin sidebar, and leftover starter assets/dead `products` array. |
| **Documentation** | **8.5 / 10** | Comprehensive `README.md` with Mermaid diagrams, API table, setup, DB safety, Test Mode notice, and `.env.example` templates. Deduction for placeholder screenshots and outdated `.bolt/memory.md`. |
| **Demo Readiness** | **8.8 / 10** | Stable, visually impressive, honestly scoped to Test Mode, and easy to walk through in 5–8 minutes once Render is warmed up and screenshots are added. |

---

## 13. Recommended Next Steps (Awaiting Approval — No Changes Made)

### A. Must Fix Before Demonstration (High-Value, Low-Risk)

1. **`A11Y-1` — Fix skip-to-content target on all routes**
   - **File:** `app/frontend/src/App.tsx` (lines 266, 524) + `Cart.tsx`, `Login.tsx`, `Register.tsx`, `OrderSuccess.tsx`, `ProductDetails.tsx`, `Checkout.tsx`, `OrderHistory.tsx`, `InfoPage.tsx`, `NotFound.tsx`, `Admin*.tsx`
   - **Current:** Skip link points to `#main-content`, which only exists on the homepage (`App.tsx:524`).
   - **Expected:** Pressing Tab → Enter on the skip link jumps focus to the main content on **every** route.
   - **Proposed fix:** Add `id="main-content"` to each page's `<main>` landmark (and change outer `<div>`/`<section>` to `<main>` on `Cart`, `Login`, `Register`, and `OrderSuccess` non-captured branches — resolving `A11Y-4` simultaneously).
   - **Regression risk:** Very low (semantic tag + `id` only; preserve existing class names).
   - **Verification:** Re-run Chromium audit across all 20 routes verifying `document.getElementById('main-content') !== null` + Playwright `hardening.spec.ts`.

2. **`A11Y-2` — Fix `.primary-button` WCAG contrast (`4.23:1 → 5.70:1`)**
   - **File:** `app/frontend/src/index.css` / component CSS defining `.primary-button`
   - **Current:** White text (`#ffffff`) on `#8b5cf6` yields `4.23:1` (fails AA `4.5:1` for `12px` text).
   - **Expected:** Minimum `4.5:1` contrast ratio.
   - **Proposed fix:** Change base `.primary-button` background to `#7c3aed` (`5.70:1`) and hover to `#6d28d9` (`7.10:1`).
   - **Regression risk:** Very low (subtle deeper violet shift, preserves dark theme).
   - **Verification:** Re-run `audit-deep-qa.cjs` contrast sampler and verify `>= 4.5:1`.

3. **`SEC-2` — Add Vercel security headers**
   - **File:** `app/frontend/vercel.json`
   - **Current:** Contains only SPA rewrites; live frontend lacks `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`.
   - **Expected:** Baseline hardening headers served on all frontend routes.
   - **Proposed fix:** Add a `"headers"` array for `"source": "/(.*)"` matching the backend's headers.
   - **Regression risk:** Very low (does not block Razorpay Checkout modal or Unsplash images).
   - **Verification:** JSON syntax check + verify headers post-deploy.

### B. Should Improve (Quality & Portfolio Polish)

4. **`A11Y-3` — Modal focus management (focus-in, trap, restore)**
   - **File:** `app/frontend/src/pages/AdminProducts.tsx` (lines 633–662) + `AdminOrders.tsx` / `AdminCustomers.tsx`
   - **Current:** Opening modal leaves focus outside; closing via Escape does not return focus to the trigger button.
   - **Expected:** Focus moves to first interactive element / dialog on open, traps `Tab` inside, and returns to trigger on close.
   - **Proposed fix:** Add a small shared `useAccessibleModal` hook (zero new dependencies).
   - **Regression risk:** Low. **Verification:** Re-run `MODAL_A11Y` check in Chromium.

5. **`UX-1` — Persist `/order-success` on refresh**
   - **File:** `app/frontend/src/pages/OrderSuccess.tsx` (and `Checkout.tsx:101`)
   - **Current:** Refreshing clears `location.state.order` and shows *"Payment confirmation pending"*.
   - **Expected:** Confirmed order summary survives a page reload for the authenticated owner.
   - **Proposed fix:** Save last confirmed `orderNumber` in `sessionStorage` (cleared on logout) and fetch from `getUserOrders(token)` when `location.state` is empty.
   - **Regression risk:** Low. **Verification:** Playwright test refreshing `/order-success` after mock/test capture.

6. **`SEC-5` — Enforce `originalPrice > price` in backend `validateProductInput`**
   - **File:** `app/backend/src/routes/adminRoutes.ts` (lines 383–399)
   - **Current:** Only validated client-side in `AdminProducts.tsx`.
   - **Expected:** API rejects invalid `originalPrice <= price` with HTTP `400`.
   - **Proposed fix:** Check against provided `price` (or existing DB `price` on `PATCH`).
   - **Regression risk:** Low. **Verification:** Backend build + focused Playwright admin API test.

7. **`A11Y-5` + `SEO-1` + `DOC-1`**
   - Adjust footer/cart headings to remove `h1 → h3` skips.
   - Add Open Graph / Twitter Card metadata and `public/robots.txt`.
   - Add real screenshots to `README.md` (Storefront, Product Details, Checkout Test Mode, Admin Dashboard).

### C. Optional Future Enhancements (Out of Current Demo Scope)

- Add `express-rate-limit` on `/api/auth` and `/api/payments` (`SEC-1`, requires dependency install approval).
- Raise password minimum from `6` to `8` characters (`SEC-3`).
- Fail closed if `RAZORPAY_KEY_ID` does not start with `rzp_test_` (`SEC-4`).
- Extract shared `AdminSidebar` component, split `adminRoutes.ts`, remove unused starter assets / dead `products.ts` array / root empty `package-lock.json` / outdated `.bolt/memory.md` (`MNT-1`, `MNT-2`).
- Lazy-load Admin routes via `React.lazy` and add Prisma secondary indexes on `Order`/`Product` (`PERF-1`).
- Add CSP header and refresh-token/revocation architecture if evolving beyond a college demo (`SEC-7`).

---

*End of audit report. No project source code, configuration, database records, or deployments were modified.*

---

## 14. Post-Audit Implementation & Verification Results (Approved Phase A & Phase B)

Sections 1–13 above preserve the **original read-only audit findings** as recorded on commit `cb60f35`. Following user approval, **only** the 9 approved Phase A & Phase B items were implemented — zero new npm dependencies were added, no out-of-scope items (`SEC-1`, `SEC-3`, `SEC-4`, `MNT-1`, `MNT-2`, `PERF-1`) were touched, and no commits, pushes, deployments, migrations, or production database changes were made.

### Implemented Fixes

| ID | Status | Files Changed | Summary of Change |
|---|---|---|---|
| **A11Y-1** | **COMPLETED** | `Cart.tsx`, `Login.tsx`, `Register.tsx`, `Checkout.tsx`, `OrderSuccess.tsx`, `OrderHistory.tsx`, `InfoPage.tsx`, `NotFound.tsx`, `ProductDetails.tsx`, `Unauthorized.tsx` | Added `id="main-content"` to every non-admin route's primary `<main>` landmark so the skip-to-content link works consistently across all routes (no nested `<main>`). |
| **A11Y-2** | **COMPLETED** | `app/frontend/src/App.css` | Updated `.primary-button` from `#8b5cf6` (`4.23:1`) to `#7c3aed` (**`5.70:1`** against white, PASS WCAG 2.2 AA) and hover from `#7541e8` to `#6d28d9` (**`7.10:1`**). |
| **A11Y-4** | **COMPLETED** | `Cart.tsx`, `Login.tsx`, `Register.tsx`, `OrderSuccess.tsx` | Replaced outer `<div>` / `<section>` wrappers with semantic `<main id="main-content">` (including pending, verifying, error, and cancelled branches of `OrderSuccess.tsx`). |
| **SEC-2** | **COMPLETED** | `app/frontend/vercel.json` | Added `headers` block for `/(.*)` with `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(), microphone=(), geolocation=()`. |
| **A11Y-3** | **COMPLETED** | `app/frontend/src/pages/AdminProducts.tsx` | Added focus-in on modal open, `Tab` / `Shift+Tab` focus trap, `Escape` dismissal (preserving `!saving` / `!deleting` guards), and focus restoration to the triggering element on close. Separate effects prevent `saving`/`deleting` state updates from stealing focus. |
| **UX-1** | **COMPLETED** | `app/frontend/src/pages/Checkout.tsx`, `app/frontend/src/pages/OrderSuccess.tsx` | `Checkout.tsx` passes `?order=<orderNumber>` in the confirmation URL. `OrderSuccess.tsx` **always** verifies ownership and payment status from the backend via `getUserOrders(token)` (never trusting arbitrary client-provided order state), with loading/error/pending/cancelled/confirmed states preserved. |
| **SEC-5** | **COMPLETED** | `app/backend/src/routes/adminRoutes.ts` | Enforced `originalPrice > price` server-side in `validateProductInput` and against effective `price`/`originalPrice` on `PATCH /products/:id` (only when `price` or `originalPrice` is supplied, preserving stock-only updates and `originalPrice: null`). Updated `isValidation` matching to return HTTP `400`. |
| **A11Y-5** | **COMPLETED** | `app/frontend/src/App.tsx`, `App.css`, `Cart.tsx`, `Cart.css` | Changed footer column headings (`<h3>` → `<h2>`) and cart item headings (`<h3>` → `<h2>`) with identical CSS styling to eliminate `h1 → h3` skips. |
| **SEO-1** | **COMPLETED** | `app/frontend/index.html`, `app/frontend/public/robots.txt` (new) | Added accurate educational-demo Open Graph and Twitter Card metadata (no invented claims or inaccurate canonical URLs) and created `robots.txt` disallowing `/admin`, `/admin/`, `/cart`, `/checkout`, `/orders`, `/order-success`, `/login`, `/register`, and `/unauthorized`. |
| **TEST-ISO** | **COMPLETED** | `app/playwright.config.ts` | While running the new real-browser `/order-success` test, discovered `app/frontend/.env` overrides `VITE_API_URL` to the remote host. Added `env: { VITE_API_URL: 'http://localhost:5000/api' }` to the frontend `webServer` entry so all Playwright browser tests stay strictly isolated against the local test backend. |

### Post-Fix Verification Results

| Check | Result | Exit Code | Details |
|---|---|---:|---|
| Backend build (`npm.cmd run build`) | **PASS** | `0` | Clean `tsc` compilation |
| Test DB safety guard (`npm.cmd run test:guard`) | **PASS** | `0` | `Test database safety check passed for novacart_test_db.` |
| Frontend lint (`npm.cmd run lint`) | **PASS** | `0` | `0` errors, `0` warnings |
| Frontend build (`npm.cmd run build`) | **PASS** | `0` | `642ms`; `dist/index.html` `1.39 kB` (`0.53 kB` gz), CSS `77.66 kB` (`14.36 kB` gz), JS `407.11 kB` (`115.76 kB` gz) |
| Playwright E2E suite (`npm.cmd test -- npx.cmd playwright test`) | **PASS** | `0` | **72 passed (21.1s)**, 0 failed, 0 skipped (up from 66 baseline; 6 new regression tests added in `hardening.spec.ts` #8–#13) |
| Chromium 4-viewport visual & a11y QA (`audit-deep-qa.cjs`) | **PASS** | `0` | **80/80 renders** clean (`0` overflows, `0` broken images, `0` console/page errors); **0 missing `<main>`**, **0 missing `#main-content`**, **0 heading skips**; `.primary-button` contrast **`5.70:1`**; mobile drawer open & Escape close verified; `MODAL_A11Y` `activeInsideModal: true` (focus-return verified by Playwright Test 13 `expect(addButton).toBeFocused()` — the scratch script checked case-sensitive `'Add Product'` vs `'Add product'`) |
| `vercel.json` & `dist/robots.txt` check | **PASS** | `0` | Valid JSON with all 4 headers; `dist/robots.txt` present |
| `git diff --check` | **PASS** | `0` | Clean whitespace check |

### Remaining Out-of-Scope Items (Unchanged by Design)
- `SEC-1`: Rate limiting (`express-rate-limit` not installed)
- `SEC-3`: Password minimum remains `6` chars
- `SEC-4`: Non-test Razorpay key still warns rather than throwing
- `MNT-1` / `MNT-2`: Refactoring/cleanup untouched
- `PERF-1`: No `React.lazy` code splitting or secondary DB indexes added
- `DOC-1`: Screenshots in `README.md` still placeholders

