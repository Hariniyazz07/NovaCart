# Project memory

## Product intent & audience

- E-commerce app "NovaCart": product catalog, cart, checkout, orders, admin dashboard. Indian market (Razorpay payments, INR, PIN-code validation).
- Two user roles: customers and admins (separate admin dashboard with analytics, product/order/customer management).
- Pre-launch stage; audit completed, implementation roadmap pending.

## Brand personality & voice

- Trust-sensitive: hero currently claims "10K+ customers / 500+ products" — flagged as unsubstantiated at launch; prefers honest, evidence-backed claims.

## Visual design & UX direction

- React SPA; `App.tsx` is a 345-line monolith containing Navbar + HomePage — planned split into `Navbar` component and separate `HomePage`, plus a new `ProductDetail` page.
- Header search button and mobile menu button are dead (do nothing) — wire up or remove.
- Missing UX pattern: no 401 interceptor in `api.ts`; expired JWT (7-day expiry) leaves users on broken pages — plan is redirect-to-login on 401.
- Categories currently hardcoded in frontend; plan is to derive them from the API/database.
- No `dangerouslySetInnerHTML` anywhere (XSS-safe).

## Decisions, constraints & rationale

- Architecture: React SPA on Vercel + Express backend on Render + TiDB Cloud (Prisma, pinned CA cert). Hosting audit concluded: keep current stack; Cloudflare Workers incompatible with Express; Render must move to the $7/mo always-on tier (free tier's 15-min sleep causes ~50s cold starts, breaking Razorpay webhooks). Vercel commercial use requires Pro.
- Critical blocker: Razorpay returns 400 Access Denied — root cause is external (account activation/keys on Razorpay dashboard, not code). User's independent PowerShell test failed identically. Code-side rollback works correctly (order cancelled, stock restored).
- `razorpay/dist/utils/razorpay-utils` (private SDK import) to be replaced with native `crypto` HMAC-SHA256 verification (~5 lines).
- Backend gaps to add: helmet, rate limiting (login 10/15min, checkout 5/15min), input length caps, startup env validation, remove public `/api/db-test`, deepen `/api/health` to ping DB.
- Product API returns all products; move search/filter/pagination server-side (admin routes show the pattern to copy).
- Password policy: raise 6-char minimum to 8+.
- Database: 8 Prisma models; only additive migrations allowed (indexes on `Order(userId, createdAt)`, `Order(status)`, `Product(category)`; webhook event cleanup job). No drops/renames/type changes; production TiDB data must be preserved and untouched.
- Seven-phase roadmap agreed: (1) critical bugs/stability, (2) backend reliability, (3) frontend, (4) checkout/payment testing, (5) deployment config, (6) automated QA — Playwright configured with 6 spec files + DB-safety guard but never executed — (7) launch with a monitoring week. Phase ordering: Phase 4 depends on Phase 1.
- Agreed immediate next action: user fixes Razorpay account/keys externally before any code work; no code changes during audit.
- Secrets handling: user manages all key/env values; values never shared with the assistant; secrets redacted in logs.

## Open questions & assumptions

- Razorpay account activation status unconfirmed (may require KYC before live keys).
- Playwright test suite pass state unknown — needs a run against a disposable test DB.
- Cart quantity PATCH has a minor check-then-write race (bounded: checkout re-validates stock transactionally, so overselling impossible).
- Money handled as JS floats post-Decimal→Number conversion — lossless at current price range; revisit if catalog prices grow.
- Payment expiry window can briefly race the 60-second cleanup timer (self-healing, accepted).
- Phase 1 code fixes (native-crypto signature check, startup validation, helmet + rate limiting, db-test removal) awaiting user's go-ahead.