# NovaCart — Full-Stack E-Commerce Demonstration Platform

NovaCart is a modern, responsive **full-stack e-commerce demonstration website** built as a college portfolio project. It showcases a complete online shopping workflow—from product discovery and persistent carts to simulated Razorpay Test Mode checkout, customer order history, and a role-based admin dashboard.

> **Educational Demo Notice:** NovaCart is **not** a real commercial business. Payments run exclusively in **Razorpay Test Mode**, no real money is collected, and no physical products are shipped or delivered. Do not enter real card details, UPI PINs, or sensitive personal information.

---

## Live Deployment & Repository

| Service | URL |
|---|---|
| Frontend (Vercel) | https://nova-cart-jade.vercel.app |
| Backend (Render) | https://novacart-backend-nab7.onrender.com |
| Backend Health Check | https://novacart-backend-nab7.onrender.com/api/health |
| GitHub Repository | https://github.com/Hariniyazz07/NovaCart |

---

## Objectives & Key Features

### Objectives
- Demonstrate clean separation between a TypeScript React SPA and a typed Express + Prisma REST API.
- Enforce real-world security fundamentals (password hashing, JWT HS256 verification, RBAC, server-side checkout totals, constant-time HMAC signature checks, webhook idempotency, redacted error logs).
- Deliver an accessible, responsive dark-themed storefront across desktop, laptop, tablet, and mobile viewports.

### Storefront & Customer Experience
- **Homepage:** Dark premium hero with live catalogue stats, highlights strip, top-rated featured picks, populated category department cards, and Test Mode showcase banner.
- **Product Catalogue:** Search (name, category, description), category filter pills, price range filter, sorting (Featured, Price low–high, Price high–low, Highest rated, Name A–Z), loading skeletons, error retry panel, and empty-filter state.
- **Product Details (`/products/:id`):** Stock availability badges, guarded discount calculations, validated quantity selector capped to available stock, add-to-cart feedback, buy-now shortcut, image fallback, and independent related-products fetching.
- **Shopping Cart (`/cart`):** Guest cart persisted in `localStorage` and merged into the database cart upon login; stock-capped quantity controls, remove item, clear cart, free demo delivery threshold (`₹4,999`), and toast notifications.
- **Checkout & Test Payments (`/checkout`):** Two-column sticky layout, client- and server-side delivery validation (including field max-length caps), server-side subtotal/delivery/total calculation, Razorpay Test Mode modal integration, and clear Test Mode disclaimer banner.
- **Authentication (`/login`, `/register`):** Registration/login with `bcryptjs` password hashing, JWT authentication, automatic `401` expired-session logout with redirect notice, password visibility toggle, and return-to-route redirects.
- **Customer Account & Orders (`/orders`):** Profile summary card, loading/error/empty states, order & payment status badges, Razorpay payment IDs, expandable delivery details, and price breakdowns.
- **Order Confirmation (`/order-success`):** Displays order confirmation only after server-side Razorpay Test Mode signature verification and capture confirmation.
- **Information Pages:** Responsive `InfoPage` with cross-navigation and honest educational-demo disclaimers across `/about`, `/contact`, `/privacy-policy`, `/terms`, `/shipping-policy`, and `/refund-policy`.
- **404 Fallback:** Friendly catch-all route for unknown paths.

### Admin Module (Role-Protected)
- **Dashboard (`/admin`):** Revenue, orders, customers, products, pending orders, and low-stock analytics with date-range filtering, SVG revenue/orders chart, best-selling products, low-stock alerts, and live payment status badges.
- **Product Management (`/admin/products`):** Search, category/stock filters, sorting, pagination, create/edit modal (with `originalPrice > price` validation), safe delete protection for ordered items, and inline stock controls.
- **Order Management (`/admin/orders`):** Search, status/date filtering, sorting, pagination, detailed order & Razorpay payment inspection, and validated status transitions with one-time stock restoration on cancellation.
- **Customer Directory (`/admin/customers`):** KPIs, search, activity/date filters, sorting, pagination, and customer profile modal with recent order history (never exposes password hashes or tokens).

### Accessibility & Reliability
- Keyboard-accessible **skip-to-content** link, global `:focus-visible` focus rings, and `prefers-reduced-motion` support.
- `Escape` key and backdrop-click dismissal for admin modals and mobile navigation drawer; `aria-expanded` / `aria-controls` on notification controls.
- Redacted diagnostic logging (`getSafeErrorDiagnostics`) across backend routes and middleware.

---

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite 8, React Router 7, Lucide Icons, Custom CSS |
| Backend | Node.js, Express 5, TypeScript |
| Database | TiDB Cloud (MySQL-compatible) in production; MySQL 8+ locally for tests |
| ORM | Prisma 6 (`@prisma/client` & `prisma` 6.19.x) |
| Authentication | JWT (`HS256` pinned) + `bcryptjs` |
| Payments | Razorpay (Test Mode only) |
| E2E Testing | Playwright (Chromium) |
| Hosting | Vercel (Frontend), Render (Backend) |

---

## Architecture Overview

```mermaid
flowchart LR
    U[Browser / Customer & Admin] --> FE[React + Vite SPA<br/>Vercel]
    FE -->|HTTPS REST + Bearer JWT| API[Express 5 API<br/>Render]
    API -->|Prisma 6 over TLS| DB[(TiDB Cloud / MySQL)]
    FE -->|Razorpay Test Modal| RZP[Razorpay Test Mode]
    RZP -->|Signed Webhooks| API
    API -->|Signature & Status Verify| RZP
```

---

## Project Structure

```text
NovaCart/
|-- README.md
|-- .gitignore
|-- app/
    |-- package.json                  # Guarded Playwright runner
    |-- playwright.config.ts
    |-- scripts/
    |   |-- run-safe-tests.cjs        # Enforces novacart_test_db safety guard
    |-- tests/e2e/                    # Smoke, auth, cart, payment, admin, security specs
    |-- backend/
    |   |-- .env.example              # Safe placeholder env template
    |   |-- package.json
    |   |-- prisma.config.ts
    |   |-- prisma.test.config.ts
    |   |-- tsconfig.json
    |   |-- certs/tidb-ca.pem
    |   |-- prisma/
    |   |   |-- schema.prisma
    |   |   |-- migrations/
    |   |-- scripts/testDatabaseSafety.cjs
    |   |-- src/
    |       |-- server.ts
    |       |-- prisma.ts
    |       |-- loadEnvironment.ts    # Startup env validation
    |       |-- safeErrorDiagnostics.ts
    |       |-- paymentErrorDiagnostics.ts
    |       |-- middleware/authMiddleware.ts
    |       |-- routes/
    |       |   |-- authRoutes.ts
    |       |   |-- productRoutes.ts
    |       |   |-- cartRoutes.ts
    |       |   |-- orderRoutes.ts
    |       |   |-- paymentRoutes.ts
    |       |   |-- adminRoutes.ts
    |       |-- scripts/
    |           |-- createAdmin.ts
    |           |-- seedProducts.ts
    |-- frontend/
        |-- .env.example              # Safe placeholder env template
        |-- package.json
        |-- index.html
        |-- vite.config.ts
        |-- vercel.json               # SPA rewrite rules
        |-- tsconfig.json / tsconfig.app.json
        |-- src/
            |-- App.tsx / App.css
            |-- main.tsx / index.css
            |-- auth/                 # Login.tsx, Register.tsx, Auth.css
            |-- components/           # ProductCard.tsx, ProtectedRoute.tsx
            |-- context/              # AuthContext, CartContext, OrderContext
            |-- data/products.ts
            |-- services/api.ts
            |-- pages/
                |-- ProductDetails.tsx / .css
                |-- Cart.tsx / .css
                |-- Checkout.tsx / .css
                |-- OrderSuccess.tsx / .css
                |-- OrderHistory.tsx / .css
                |-- InfoPage.tsx / .css
                |-- NotFound.tsx
                |-- Unauthorized.tsx
                |-- Admin.tsx / .css
                |-- AdminProducts.tsx / .css
                |-- AdminOrders.tsx / .css
                |-- AdminCustomers.tsx / .css
```

---

## Database Schema Overview

NovaCart uses **8 Prisma models** (plus `_prisma_migrations`) with MySQL-compatible types:

```mermaid
erDiagram
    User ||--o| Cart : owns
    User ||--o{ Order : places
    Cart ||--o{ CartItem : contains
    Product ||--o{ CartItem : referenced_by
    Order ||--o{ OrderItem : contains
    Product ||--o{ OrderItem : purchased_as
    Order ||--o| Payment : paid_by
```

| Model | Purpose | Key Constraints / Relations |
|---|---|---|
| `User` | Customer & admin accounts | Unique `email`, `role` (`CUSTOMER`/`ADMIN`), `passwordHash` |
| `Product` | Catalogue items & inventory | `price`, optional `originalPrice`, `stock`, `rating`, `category` |
| `Cart` | One persistent cart per user | Unique `userId` (`onDelete: Cascade`) |
| `CartItem` | Products inside a user's cart | Unique `(cartId, productId)` |
| `Order` | Order header & delivery snapshot | Unique `orderNumber`, `status` enum, `stockDeducted` flag |
| `OrderItem` | Immutable line-item snapshot | Stores `productName`, `price`, `quantity` at purchase time |
| `Payment` | Razorpay Test Mode payment state | Unique `orderId`, `razorpayOrderId`, `razorpayPaymentId`, `status`, `expiresAt` |
| `RazorpayWebhookEvent` | Webhook idempotency log | Primary key `eventId` prevents duplicate event processing |

---

## API Documentation

All protected routes require `Authorization: Bearer <JWT>`. Admin routes additionally verify `role === 'ADMIN'` in the database.

### System & Public
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Server & database connectivity check (`200` / `503`) |
| `GET` | `/api/products` | Public | List products (optional `search`, `category`, `minPrice`, `maxPrice`, `sort`) |
| `GET` | `/api/products/:id` | Public | Fetch a single product by integer ID |

### Authentication
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | Public | Register a new `CUSTOMER` (ignores injected `role`) |
| `POST` | `/api/auth/login` | Public | Authenticate user and return JWT + safe user profile |
| `GET` | `/api/auth/me` | JWT | Return current authenticated user profile |

### Cart & Orders
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/cart` | JWT | Fetch the authenticated user's cart |
| `POST` | `/api/cart/items` | JWT | Add a product to cart (stock-validated) |
| `PATCH` | `/api/cart/items/:productId` | JWT | Update cart item quantity |
| `DELETE` | `/api/cart/items/:productId` | JWT | Remove an item from cart |
| `DELETE` | `/api/cart` | JWT | Clear the authenticated user's cart |
| `GET` | `/api/orders` | JWT | List the authenticated user's orders |
| `POST` | `/api/orders` | JWT | Disabled (`410`) — checkout must go through `/api/payments/order` |

### Payments (Razorpay Test Mode)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/api/payments/order` | JWT | Validate delivery details, reserve stock, create/reuse Test Mode order |
| `POST` | `/api/payments/verify` | JWT | Verify HMAC-SHA256 signature (`timingSafeEqual`) and capture status |
| `GET` | `/api/payments/:orderNumber/status` | JWT | Sync & return owner's payment/order status |
| `POST` | `/api/payments/webhook` | Webhook HMAC | Raw-body signature-verified, idempotent Razorpay webhook receiver |

### Admin
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/admin/me` | Admin | Fetch administrator profile |
| `GET` | `/api/admin/dashboard` | Admin | Analytics cards, sales time-series, best sellers, low stock, recent orders |
| `GET` | `/api/admin/products` | Admin | Search, filter, sort, paginate products |
| `POST` | `/api/admin/products` | Admin | Create product |
| `PATCH` | `/api/admin/products/:id` | Admin | Update product fields or stock |
| `DELETE` | `/api/admin/products/:id` | Admin | Delete product (blocked if referenced by orders) |
| `GET` | `/api/admin/orders` | Admin | Search, filter, sort, paginate orders |
| `GET` | `/api/admin/orders/:id` | Admin | Detailed order & payment view |
| `PATCH` | `/api/admin/orders/:id/status` | Admin | Validated status transitions; restores inventory on unpaid cancel |
| `GET` | `/api/admin/customers` | Admin | Customer stats, search, activity/date filters, pagination |
| `GET` | `/api/admin/customers/:id` | Admin | Customer profile & recent order history |

---

## Local Development Setup

### Prerequisites
- Node.js (LTS) and npm
- MySQL 8+ or TiDB Cloud database
- Git

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/Hariniyazz07/NovaCart.git
cd NovaCart

cd app && npm install
cd backend && npm install
cd ../frontend && npm install
```

### 2. Configure Environment Variables
Copy the placeholder templates and fill in your own local values (never commit `.env` or `.env.test`):
```bash
cp app/backend/.env.example app/backend/.env
cp app/frontend/.env.example app/frontend/.env
```

For automated Playwright tests, create `app/backend/.env.test` targeting a dedicated local MySQL database named **`novacart_test_db`** (enforced by `scripts/testDatabaseSafety.cjs`). Use `caching_sha2_password` for the local test MySQL user and dedicated test-only `JWT_SECRET`, `FRONTEND_URL`, and `RAZORPAY_*` values.

### 3. Database Setup (Prisma 6)
From `app/backend`:
```bash
npx prisma generate
npx prisma migrate deploy
# Optional sample catalogue (preserves existing stock):
npx tsx src/scripts/seedProducts.ts
# Optional admin account (requires ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD):
npm run create-admin
```

### 4. Run Development Servers
```bash
# Terminal 1 — Backend (http://localhost:5000)
cd app/backend && npm run dev

# Terminal 2 — Frontend (http://localhost:5173)
cd app/frontend && npm run dev
```

*(Windows PowerShell note: if script execution policy blocks `npm.ps1`, use `npm.cmd` and `npx.cmd`.)*

---

## Test Payment Instructions (Razorpay Test Mode)

1. Ensure `RAZORPAY_KEY_ID` starts with `rzp_test_` (Live Mode is disabled for this educational demo).
2. Register or sign in with a test account and add an in-stock product to the cart.
3. Proceed to `/checkout`, enter **sample** delivery details (10-digit Indian mobile pattern starting with `6–9` and 6-digit PIN).
4. Click **Pay (Test Mode)** to launch the Razorpay Test Mode modal and complete using Razorpay's official test payment options.
5. The backend verifies the signature (`timingSafeEqual`), confirms capture with Razorpay, records the order as `CONFIRMED`, clears ordered items from the cart, and opens `/order-success`.

---

## Build, Lint & Automated Testing

```bash
# Backend build, unit tests & test DB safety check (from app/backend)
npm run build
npm run test:unit
npm run test:guard
npm run prisma:test:deploy   # applies migrations ONLY to novacart_test_db

# Frontend lint & build (from app/frontend)
npm run lint
npm run build

# Playwright E2E suite (from app)
npx playwright install chromium
npm test -- npx playwright test
```

### Continuous Integration (GitHub Actions)

The repository includes [`.github/workflows/ci.yml`](.github/workflows/ci.yml), which runs on every pull request and push to `main`:

1. **`build-and-lint`:** Uses Node.js 22 LTS and `npm ci` to generate and validate the Prisma schema, compile the backend (`tsc`), run backend unit tests (`node --test` via `tsx`), run frontend ESLint, and build the frontend production bundle.
2. **`e2e-tests`:** Provisions an ephemeral `mysql:8.0` service database named `novacart_test_db` with throwaway CI credentials (never production TiDB or real Razorpay keys), runs `test:guard`, deploys Prisma migrations, installs Playwright Chromium, and executes the full E2E regression suite.

Backend ESLint is intentionally not added yet because the backend package does not currently depend on ESLint; strict `tsc` compilation runs in CI instead.

---

## Screenshots

Add captured screenshots of your deployment here when presenting your portfolio:
- Storefront homepage (desktop & mobile) — *add image*
- Product details & shopping cart — *add image*
- Checkout & Razorpay Test Mode modal — *add image*
- Customer order history & admin dashboard — *add image*

---

## Security Practices

- `bcryptjs` password hashing (12 salt rounds; minimum `8` chars for customer accounts, `12+` chars for admin bootstrap); password hashes never returned in responses
- `HS256`-pinned JWT verification (7-day expiry) with automatic frontend `401` session expiration logout
- Database-verified `ADMIN` role enforcement on all `/api/admin/*` routes
- Startup environment variable validation (`loadEnvironment.ts`, `envValidation.ts`): enforces `JWT_SECRET >= 32` characters in production and fails closed if any non-`rzp_test_` Razorpay key is configured
- Security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Cross-Origin-Resource-Policy`, `Permissions-Policy`, `Strict-Transport-Security: max-age=31536000` without `includeSubDomains`/`preload`, and `Content-Security-Policy-Report-Only` on Vercel) and `x-powered-by` disabled
- Request size limits (`100kb` JSON, `256kb` raw webhook) and clean JSON error/404 responses
- Constant-time HMAC-SHA256 payment verification, webhook signature validation, and duplicate webhook event protection
- Safe diagnostic redaction (`safeErrorDiagnostics.ts`, `paymentErrorDiagnostics.ts`)
- Parameterized Prisma queries and strict input validation across auth, cart, checkout, and admin routes

---

## Known Limitations & Future Enhancements

- **Educational demo scope:** No real-money payments, refunds, physical shipments, emails, or contact-form backend dispatch.
- **Render free tier:** Cold starts can cause brief wakeup delays on idle backends (a paid always-on instance is recommended for real webhook reliability).
- **Rate limiting (in-memory):** Configurable via `RATE_LIMIT_LOGIN_MAX` (15/15m), `RATE_LIMIT_REGISTER_MAX` (10/60m), `RATE_LIMIT_PAYMENT_ORDER_MAX` (15/15m), `RATE_LIMIT_PAYMENT_VERIFY_MAX` (25/15m), `RATE_LIMIT_PAYMENT_STATUS_MAX` (40/5m), and `RATE_LIMIT_PAYMENT_WEBHOOK_MAX` (300/1m). Set `TRUST_PROXY=1` on Render (default when `NODE_ENV=production`). A shared Redis store is recommended if scaling horizontally.
- **Catalog pagination:** Public `/api/products` returns all products (suitable for small demo catalogues); server-side pagination can be added as catalogues grow.
- **Manual refund reconciliation:** Late `payment.captured` events on cancelled orders keep `order.status = CANCELLED` and `stockDeducted = false`, log a `LATE_CAPTURE_ON_CANCELLED_ORDER` warning, and surface in the Admin Dashboard/Orders (`PAID_CANCELLED` filter) for manual review in the Razorpay Dashboard.
- **Float math for display:** Totals converted from Prisma `Decimal` to JS `number` for display; exact `Decimal` arithmetic is recommended for large commercial scales.
- **Future enhancements:** Password-reset flow, wishlist, product reviews, refund workflow, email notifications, and server-side image uploads.

---

## License & Disclaimer
Created as an educational college demonstration project. Not intended for real commercial transactions.
