# NovaCart — Full-Stack E-Commerce Demonstration Platform

NovaCart is a modern, responsive **full-stack e-commerce demonstration website** built as a college project. It showcases a complete shopping experience—from product discovery and persistent carts to simulated Razorpay Test Mode payments, customer order history, and a role-based admin dashboard.

> **Educational Demo Notice:** NovaCart is **not** a real commercial business. Payments run exclusively in **Razorpay Test Mode**, no real money is collected, and no physical products are shipped or delivered. Do not submit real card details, UPI PINs, or sensitive personal data.

---

## Live Deployment & Repository

| Service | URL |
|---|---|
| Frontend (Vercel) | https://nova-cart-jade.vercel.app |
| Backend (Render) | https://novacart-backend-nab7.onrender.com |
| Backend Health Check | https://novacart-backend-nab7.onrender.com/api/health |
| GitHub Repository | https://github.com/Hariniyazz07/NovaCart |

---

## Features

### Storefront & Customer Experience
- **Homepage:** Dark premium hero section with live catalogue stats, highlights strip, top-rated featured picks, interactive category department cards, and demo showcase banner.
- **Product Catalogue:** Real-time search (name, category, description), category filter pills, price range filter, sorting (Featured, Price low–high, Price high–low, Highest rated, Name A–Z), loading skeletons, error retry state, and empty-filter state.
- **Product Details (`/products/:id`):** Full product view with stock availability status, discount calculation, validated quantity selector capped to available stock, add-to-cart and buy-now actions, and related category recommendations.
- **Shopping Cart (`/cart`):** Guest cart persisted in `localStorage` and merged into the database cart on login; quantity +/- controls with stock-limit enforcement, remove item, clear cart, free demo delivery threshold (`₹4,999`), and toast notifications.
- **Checkout & Simulated Payments (`/checkout`):** Two-column responsive checkout layout, client- and server-side delivery validation, server-side subtotal/delivery/total calculation, Razorpay Test Mode checkout integration, and clear Test Mode disclaimers.
- **Authentication (`/login`, `/register`):** Registration and login with `bcryptjs` password hashing, JWT authentication, email/password validation, password visibility toggle, and redirect back to protected routes.
- **Customer Account & Orders (`/orders`):** Account summary card (name, email, role, order count), order history with loading/error/empty states, order status and payment status badges, Razorpay payment IDs, expandable delivery details, and price breakdowns.
- **Order Confirmation (`/order-success`):** Only confirms orders after server-side Razorpay Test Mode signature verification and capture confirmation; displays order ID, items, total paid, and demo delivery info.
- **Information Pages:** Responsive `InfoPage` implementation with cross-navigation and honest educational-demo disclaimers across all six routes:
  - `/about` — About Us
  - `/contact` — Contact Us
  - `/privacy-policy` — Privacy Policy
  - `/terms` — Terms & Conditions
  - `/shipping-policy` — Shipping Policy
  - `/refund-policy` — Cancellation & Refund Policy
- **404 Fallback:** Friendly catch-all page for unknown routes.

### Admin Module (Role-Protected)
- **Dashboard (`/admin`):** Revenue, orders, customers, products, pending orders, and low-stock analytics with date-range filtering, SVG revenue/orders chart, best-selling products, low-stock alerts, and recent orders displaying live payment status.
- **Product Management (`/admin/products`):** Search, category/stock filters, sorting, pagination, create/edit modal, safe delete protection for ordered items, and inline stock controls.
- **Order Management (`/admin/orders`):** Search, status/date filtering, sorting, pagination, detailed order & Razorpay payment inspection, and validated status transitions with one-time stock restoration on cancellation.
- **Customer Directory (`/admin/customers`):** Customer KPIs, search, activity/date filters, sorting, pagination, and customer profile modal with recent order history (never exposing password hashes or tokens).

---

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite 8, React Router 7, Lucide Icons, Custom CSS |
| Backend | Node.js, Express 5, TypeScript |
| Database | TiDB Cloud (MySQL-compatible) |
| ORM | Prisma 6 (`@prisma/client` & `prisma` 6.19.x) |
| Authentication | JWT (`jsonwebtoken`) + `bcryptjs` |
| Payments | Razorpay (Test Mode only) |
| E2E Testing | Playwright (Chromium) |
| Hosting | Vercel (Frontend), Render (Backend) |

---

## Architecture Overview

```text
[ Browser / React + Vite SPA (Vercel) ]
                 |
                 |  HTTPS REST API + Bearer JWT
                 v
[ Node.js + Express 5 API (Render) ]
    |-- Security headers, CORS, JSON limits, 404/error handlers
    |-- Auth middleware (protect, requireAdmin)
    |-- Routes: /auth, /products, /cart, /orders, /payments, /admin
    |-- Razorpay signature verification, webhook handler, expiry cleanup
                 |
                 |  Prisma 6 ORM (TLS)
                 v
[ TiDB Cloud / MySQL Database ]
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
    |       |-- loadEnvironment.ts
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

## Local Development Setup

### Prerequisites
- Node.js (LTS) and npm
- MySQL 8+ or TiDB Cloud database
- Git

### 1. Clone the Repository
```bash
git clone https://github.com/Hariniyazz07/NovaCart.git
cd NovaCart
```

### 2. Install Dependencies
```bash
cd app
npm install

cd backend
npm install

cd ../frontend
npm install
```

### 3. Configure Environment Variables

Never commit `.env` or `.env.test` files or share secret values.

**Backend (`app/backend/.env`) — variable names:**
- `DATABASE_URL` — MySQL / TiDB Cloud connection string
- `JWT_SECRET` — Long random string used to sign JWT tokens
- `PORT` — API port (default: `5000`)
- `FRONTEND_URL` — Comma-separated allowed CORS origins (e.g., `http://localhost:5173`)
- `RAZORPAY_KEY_ID` — Razorpay **Test Mode** key ID (`rzp_test_...`)
- `RAZORPAY_KEY_SECRET` — Razorpay **Test Mode** key secret
- `RAZORPAY_WEBHOOK_SECRET` — Razorpay **Test Mode** webhook secret
- `ADMIN_NAME` — Used only by `npm run create-admin`
- `ADMIN_EMAIL` — Used only by `npm run create-admin`
- `ADMIN_PASSWORD` — Strong password (12+ chars), used only by `npm run create-admin`

**Frontend (`app/frontend/.env`) — variable names:**
- `VITE_API_URL` — Backend API base URL (default: `http://localhost:5000/api`)

**Backend Test Environment (`app/backend/.env.test`):**
- Must point `DATABASE_URL` exclusively to a separate test database named `novacart_test_db` (enforced by `scripts/testDatabaseSafety.cjs`).

### 4. Database Setup (Prisma 6)
From `app/backend`:
```bash
npx prisma generate
npx prisma migrate deploy
```

Optional sample products import (preserves existing stock):
```bash
npx tsx src/scripts/seedProducts.ts
```

Optional admin creation (requires `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`):
```bash
npm run create-admin
```

### 5. Run Development Servers
Backend (from `app/backend`):
```bash
npm run dev
# Runs on http://localhost:5000 (health: http://localhost:5000/api/health)
```

Frontend (from `app/frontend` in a second terminal):
```bash
npm run dev
# Runs on http://localhost:5173
```

---

## Test Payment Instructions (Razorpay Test Mode)

1. Ensure the backend uses **Test Mode** credentials (`rzp_test_...`). Live Mode is not enabled and must never be used.
2. Register or sign in with a test account and add an in-stock product to the cart.
3. Proceed to `/checkout` and fill in **sample** delivery details (valid 10-digit Indian mobile pattern and 6-digit PIN).
4. Click **Pay (Test Mode)** to open the Razorpay Test Mode modal.
5. Use Razorpay's official Test Mode payment options/test cards (no real money is charged).
6. Upon capture, the backend verifies the signature (`validatePaymentVerification`), confirms payment status directly with Razorpay, records the order as `CONFIRMED`, clears ordered items from the cart, and redirects to `/order-success`.
7. View verified orders and payment statuses anytime under **My Orders** (`/orders`).

---

## Build, Lint & Automated Testing

### Production Builds
Backend (from `app/backend`):
```bash
npm run build
npm start
```

Frontend (from `app/frontend`):
```bash
npm run lint
npm run build
npm run preview
```

### Playwright End-to-End Tests
From `app`:
```bash
npx playwright install chromium
npm test -- npx playwright test
```

The test runner (`scripts/run-safe-tests.cjs`) verifies that `app/backend/.env.test` targets `novacart_test_db` before executing any test suites.

---

## Security Practices
- `bcryptjs` password hashing (12 salt rounds); hashes never exposed in API responses
- Stateless JWT auth with role-based `ADMIN` guard verified against the database
- Security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Cross-Origin-Resource-Policy`) and `x-powered-by` disabled
- Request payload size limits and clean JSON error/404 handlers
- Strict Razorpay signature validation, webhook signature verification, and duplicate webhook event protection
- Safe diagnostic redaction (`safeErrorDiagnostics.ts`, `paymentErrorDiagnostics.ts`)
- Input validation on auth, product, cart, checkout, and admin routes
- Note: Always rotate credentials if accidentally exposed and perform a dedicated production security review before any real-world deployment.

---

## License & Disclaimer
Created as an educational college demonstration project. Not licensed or intended for real commercial transactions.
