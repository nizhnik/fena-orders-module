# Orders Module — Design

Date: 2026-12-06 · Status: draft for approval
Source brief: "Fena — Full-Stack Engineering Assessment" (PDF). Section references (§) point to it.
Terminology follows [`docs/glossary.md`](../../glossary.md); project rules live in [`CLAUDE.md`](../../../CLAUDE.md).

---

## 1. Intent

Build the **Orders module** of an existing UK/IE e-commerce shop (customers and products already exist, owned by "another developer"). A customer identifies by email, builds a basket, applies an eligible coupon, reviews a server-priced quote, places an order, simulates payment, receives a confirmation email, and can request a full refund. Unpaid orders expire after 10 minutes without any browser involvement.

**Why it exists:** it is a take-home assessment for Fena (UK open-banking payments). The reviewers care less about screens than about engineering judgment: correct money handling, payment state integrity, concurrency, background processing that survives restarts and multiple instances, never losing notifications, and clearly documented assumptions (§1, §5). The brief explicitly prefers *a simple, well-justified solution over complexity*.

**Success looks like:** a reviewer runs one command, places and pays an order, watches an unpaid order expire, watches an email fail-retry-deliver, requests a refund — and the README explains every decision and limitation plainly.

## 2. Goals, non-goals, anti-goals

**Goals**
- All functional requirements of §7.1–7.5 and all architectural concerns of §5.
- All deliverables of §8.1–8.7.
- Payments-grade reliability and security within the scope of a local app (§9, §10).
- Consistent vocabulary (glossary), small focused modules, consistent UI built from shared components.

**Non-goals** (stated out of scope by the brief or by us)
- Authentication, registration, customer/product management (§6). We provide an *auth seam* (§10.1), not auth.
- Real payment/email/refund providers (§3). All simulated behind interfaces.
- Partial refunds (§7.4), shipping/fulfilment, delivery costs, multi-coupon orders, admin back-office.
- Deployment/IaC (§3). Production is described, not built.

**Anti-goals** (would make it a failure even if it "works")
- Floating-point money, or totals computed in the browser and trusted by the server.
- Any path where a status changes without the guarded transition, or two concurrent actions both "win".
- An email or refund that can silently disappear.
- Expiry that depends on the browser or on a single process staying alive.
- Over-engineering: extra infrastructure (Redis, Kafka, microservices) without a requirement driving it.
- God classes/files; business logic in routes, handlers or React components.

## 3. Constraints

- Backend Node.js + TypeScript, frontend React, DB our choice (§2). Runs locally (§3).
- Must be designed for: multiple instances, separate workloads, request-independent processing, concurrent customers, restarts/partial failures, future scale (§5).
- Customer and product data structures are given (§6.1–6.2) and may be extended (§3). The brief says initial data is provided, but **none was supplied** (confirmed with the user) — we author seed fixtures matching the given structures, and the README says so.
- Prices are minor units, VAT-exclusive; `priceList.gbpMinor`/`eurMinor` are each optional.

## 4. Approaches considered (decided)

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| **A** | PostgreSQL only; job queue in Postgres (**pg-boss**); API + separate worker process | Queue is not a separate broker; but jobs are enqueued **in the same transaction** as the state change → outbox semantics for free, one infra component | **Chosen** |
| B | Postgres + Redis + BullMQ | Familiar, but DB and queue can't commit atomically → needs an outbox + relay anyway; extra component | Rejected: more moving parts, same guarantees |
| C | Postgres + hand-rolled polling workers (`FOR UPDATE SKIP LOCKED`) | Transparent, but re-implements retries/backoff/DLQ/cron | Rejected: reinvents pg-boss |

Approach A was chosen by the user. Production would keep Postgres as the queue until throughput demands otherwise; the step-up is SQS/EventBridge fed from an outbox (documented, not built).

Other decisions made in conversation:
- Two statuses per order (order status + payment status), refunds as their own record, declines keep payment `awaiting` (compared against Stripe, Shopify, Medusa, Saleor — see §6.4).
- UI exists, React, plain but complete, responsive, shared components.
- Glossary in `docs/glossary.md`, rules in `CLAUDE.md`.
- Dev panel for demoability; resend-email action; coupon race guard; order reference; list pagination/filters; synchronous payment simulation behind a provider interface.

## 5. Stack (builder's call on patch versions; pin exact versions in lockfile)

| Concern | Choice | Why |
|---|---|---|
| Runtime | Node 24 LTS, TypeScript 5.9 (strict) | LTS; TS 7 native compiler not yet verified with toolchain |
| HTTP | Fastify 5 + `fastify-type-provider-zod` | Small, readable, built-in pino logging, schema validation, graceful `close()` |
| DB | PostgreSQL 17 | Transactions, constraints, `SKIP LOCKED`, also hosts the queue |
| Query layer | Kysely + `pg` | Typed SQL: guarded/conditional updates are visible; pg-boss `fromKysely` adapter for in-transaction enqueue |
| Migrations | Kysely Migrator, plain SQL-ish migration files | No ORM magic |
| Queue / cron | pg-boss 12 (pinned exact) — **verify at implementation start** that in-transaction `send({ db })` works with a Kysely transaction (research reports a `fromKysely` adapter since 12.17; fallback: a small `db` wrapper `{ executeSql }` bound to the transaction's client) and how `singletonKey` behaves per queue policy | Delayed jobs, retries+backoff, DLQ, singleton keys, cron, multi-instance safe |
| Contracts | Zod 4 in a shared package | One source for request/response shapes and status enums, used by API and web |
| Email | nodemailer → **Mailpit** (local SMTP + web inbox) | Real SMTP path locally; failures injected by our adapter |
| Frontend | React 19, Vite, React Router (library mode), TanStack Query 5, Mantine | Mantine provides Badge/Timeline/Table/AppShell/Notifications responsively with no design work |
| Tests | Vitest + Testcontainers (Postgres); Playwright for 1–2 e2e flows | Real DB for concurrency/transaction tests |
| Repo | pnpm workspaces; Docker Compose (postgres, mailpit, migrate, api, worker, web) | One command to run |

## 6. Business rules

### 6.1 Pricing (all integers; rates in basis points)
- Order currency = customer's `orderCurrency`. VAT rate from customer's `deliveryCountry`: **GB 2000 bp (20%), IE 2300 bp (23%)**, held in config (`VAT_RATES`), not inline.
- **Currency/country mismatch is allowed** (e.g. GB + EUR): the data model stores them independently; VAT follows delivery country, currency follows `orderCurrency`. *(Assumption.)*
- A product without a price in the order currency **cannot be ordered** (shown disabled in UI; API rejects with `PRODUCT_NOT_PRICED_IN_CURRENCY`).
- Per line, in this order (HMRC VAT Notice 700: VAT on the discounted price; per-line rounding applied consistently):
  1. `subtotalMinor = unitPriceMinor × quantity`
  2. `discountMinor = roundHalfUp(subtotalMinor × couponBp / 10000)` if the line is eligible, else 0
  3. `netMinor = subtotalMinor − discountMinor`
  4. `vatMinor = roundHalfUp(netMinor × vatRateBp / 10000)`
  5. `totalMinor = netMinor + vatMinor`
- Order totals = sums of line values. All amounts ≥ 0. Values stay well under 2^53 given quantity cap (≤ 100) — no BigInt needed; assert in code.
- Every figure, plus product name/category, unit price, currency, VAT rate and coupon %, is **snapshotted** on the order/lines.
- **Price-change protection:** `POST /orders` carries `expectedTotalMinor` from the quote the customer saw. If the recomputed total differs → `409 QUOTE_CHANGED`; UI re-quotes and asks the customer to review again.

### 6.2 Coupons
- At most **one coupon per order**, optional.
- Eligible iff: belongs to the ordering customer, `expired = false`, `0 < discountPercentage ≤ 100`, not currently reserved/redeemed (single-use, below).
- `category = null` → applies to every line. Category coupon → only lines with the same product category; if **no** line matches → reject `COUPON_NOT_APPLICABLE`.
- `discountPercentage` may be fractional; converted to basis points (round half-up) at seed/import.
- **Single-use** *(assumption — data has no usage field; we extend it)*: reserved at order creation, redeemed at payment, released on expiry. A refund does **not** restore it.
- Race safety: `coupon_redemptions` row with a **partial unique index** on `(customer_id, code) WHERE status IN ('reserved','redeemed')`. A concurrent second order hits the constraint → `409 COUPON_ALREADY_USED`.
- Order total of 0 (100% coupon) → order is confirmed immediately with payment status `paid`, no payment attempt (Stripe's "no payment required"). Event recorded.

### 6.3 Stock
- **Reserve at order creation** (Medusa/Saleor practice), release on expiry.
- Atomic: `UPDATE products SET in_stock = in_stock - :q WHERE id = :id AND (in_stock >= :q OR allow_selling_when_out_of_stock) RETURNING id` — 0 rows → `409 OUT_OF_STOCK` (names the product). Multiple products updated in **ascending product id order** to avoid deadlocks.
- `allowSellingWhenOutOfStock` → stock may go negative (backorder). UI shows "Backorder" label.
- Refund does **not** restock (we don't know goods were returned). *(Assumption.)*
- Quantity: integer 1–100 per line; duplicate product lines merged; empty basket rejected.

### 6.4 Statuses (compared with Stripe Checkout Session, Shopify, Medusa v2, Saleor)

**Order status** — "is this order alive?": `pending → confirmed | cancelled`, `confirmed → cancelled` (on refund completion; Shopify cancel-and-refund pattern). `pending → cancelled` happens on expiry **or customer cancellation**.

**Payment status** — "where is the money?":
```
awaiting ──approved──► paid ──refund requested──► refund_pending ──refund succeeded──► refunded
   │                                                   │      ▲
   │ declined: stays                 refund failed     ▼      │ retry refund
   │ awaiting (retry)                (final) ──► refund_failed ┘
   ├──expiresAt reached──► expired ──late approval──► refund_pending (auto-refund)
   └──customer cancels───► cancelled
```

Allowed combinations (enforced by the transition module; anything else is a bug):

| Order | Payment | Meaning | Actions offered |
|---|---|---|---|
| pending | awaiting | Created, unpaid (may have declined attempts) | Approve / Decline payment |
| confirmed | paid | Paid | Request refund |
| confirmed | refund_pending | Refund in progress | — |
| cancelled | refunded | Fully refunded | — |
| cancelled | expired | Not paid within window | Reorder |
| cancelled | cancelled | Cancelled by the customer before payment | Reorder |
| confirmed / cancelled | refund_failed | Refund failed after all retries; money still held | Retry refund |
| cancelled | refund_pending → refunded | Late payment auto-refund | — |

- **Payment attempt**: separate record, outcome `approved | declined` (+ simulated decline reason). Declines are retryable until expiry.
- **Refund**: separate record, status `pending → succeeded | failed`. At most one non-failed refund per order (partial unique index). A refund that fails permanently sets payment status `refund_failed` (honest: money is still held) and offers **Retry refund**, which creates a new refund record. Same rule for normal and late-payment refunds — no special case.
- **Notification**: separate record, status `queued → sent | failed`, with `attempts` and `lastError`. Never affects order/payment status (§7.3).
- **Customer cancellation** (decided with user): `POST /orders/:id/cancel` allowed only while payment is `awaiting`. Guarded transition → order `cancelled`, payment `cancelled`; stock and coupon reservation released immediately; delayed expiry job becomes a no-op. Races with payment/expiry resolved by the same guarded update (one wins).
- **Customer counters** updated in the same transaction as the transition: `→ paid` ⇒ `completedOrdersCount + 1`; `→ expired` or `→ cancelled` (by customer) ⇒ `abandonedOrdersCount + 1`. Refunds change neither. *(Assumption.)*

### 6.5 Payment simulation
- `POST /orders/:id/payment-attempts {outcome}` — synchronous simulated provider behind a `PaymentProvider` interface. The result flows into **one** use case, `recordPaymentOutcome`, which a production webhook handler would also call (real open-banking confirmation is asynchronous — documented in production notes).
- UI wording follows open banking: "Authorise in your bank app" → **Approve** / **Decline**.
- **Late payment**: if an approval arrives when `expires_at <= now()` — whether or not the expiry job has run yet — the payment use case expires the order first (same transition as the sweeper) and then records the approval. An approval for an expired order is recorded (`late = true`) and an automatic refund is started instead of being dropped (authorised open-banking payments generally can't be revoked). Clearly marked in the README as beyond the brief. Demoable via the dev panel ("Simulate late approval"), since the UI hides Approve once the countdown ends.

### 6.6 Expiry
- `expiresAt = createdAt + ORDER_EXPIRY_MINUTES` (default **10**, configurable for demos/tests). Computed with **database time** (`now()`), so instance clock skew doesn't matter.
- Two paths, both calling the same `expireOrder` use case (idempotent guarded update):
  1. Delayed job `order.expire` enqueued **in the order-creation transaction** with `startAfter = expiresAt`, `singletonKey = orderId`.
  2. Cron `order.sweep-expired` every minute: finds `payment_status = 'awaiting' AND expires_at <= now()` (partial index) and expires each.
- Expiry: payment → `expired`, order → `cancelled`, release stock, release coupon reservation, abandoned counter + 1, event.
- Payment-vs-expiry race: both are guarded updates (`WHERE payment_status = 'awaiting' AND expires_at > now()` for payment; `<= now()` for expiry) — exactly one wins; the loser sees 0 rows and reacts (payment → late-payment path; expiry → no-op).

### 6.7 Confirmation email
- On `→ paid`, the same transaction inserts a `notifications` row (`order_confirmation`, `queued`) and enqueues `notification.send`. Payment response returns immediately (§7.3).
- Worker renders the email from the order snapshot (lines, quantities, discount, VAT, total, currency, reference) and sends via the `Mailer` interface; SMTP `Message-ID` derived from the notification id (dedup at provider).
- Retries: exponential backoff with jitter, retry limit 5, then DLQ `notification.send.dlq` whose handler marks the notification `failed` + event.
- **Resend**: `POST /orders/:id/notifications/:notificationId/resend` resets to `queued` and enqueues again (`singletonKey` = notification id prevents duplicate in-flight sends). Production: alert on DLQ + automated re-drive.
- Refund completion sends a `refund_confirmation` email the same way (cheap reuse).
- Handler idempotency: skips if already `sent`.

### 6.8 Refunds
- `POST /orders/:id/refunds` allowed only when payment is `paid` or `refund_failed`. Transaction: refund row `pending`, payment `refund_pending`, event, enqueue `refund.process`. Returns `202`.
- Worker calls simulated `RefundProvider` (configurable failure rate) with refund id as provider idempotency reference. Success: refund `succeeded`, payment `refunded`, order `cancelled`, enqueue refund email. Retries with backoff; DLQ → refund `failed`, payment `refund_failed`, event. **Retry refund** (`POST /orders/:id/refunds` again) is allowed from `refund_failed`.
- Full amount only (= order `totalMinor`).

## 7. Data model (PostgreSQL; snake_case; all timestamps `timestamptz` UTC)

- **customers** (`id`, `name`, `email` unique, case-insensitive, `delivery_country` CHECK IN ('GB','IE'), `order_currency` CHECK IN ('GBP','EUR'), `completed_orders_count`, `abandoned_orders_count`)
- **customer_coupons** (`customer_id`, `code`, `expired`, `discount_bp` CHECK 1–10000, `category` nullable CHECK) — PK (`customer_id`,`code`)
- **products** (`id`, `name`, `short_description`, `in_stock`, `allow_selling_when_out_of_stock`, `category` nullable, `price_gbp_minor` nullable CHECK ≥0, `price_eur_minor` nullable CHECK ≥0)
- **orders** (`id` uuid, `reference` unique e.g. `FN-000123` from a sequence, `customer_id`, `customer_email`, `delivery_country`, `currency`, `vat_rate_bp`, `coupon_code`, `coupon_bp`, `subtotal_minor`, `discount_minor`, `net_minor`, `vat_minor`, `total_minor`, `order_status`, `payment_status`, `expires_at`, `paid_at`, `cancelled_at`, `created_at`, `updated_at`)
  - CHECKs: amounts ≥ 0, `net = subtotal − discount`, `total = net + vat`, status enums, valid (order_status, payment_status) pairs.
  - Indexes: (`customer_id`, `created_at` desc, `id`) for listing; partial (`expires_at`) WHERE `payment_status = 'awaiting'` for the sweeper.
- **order_lines** (`order_id`, `product_id`, `product_name`, `category`, `unit_price_minor`, `quantity` CHECK 1–100, `subtotal_minor`, `discount_minor`, `net_minor`, `vat_minor`, `total_minor`)
- **coupon_redemptions** (`id`, `customer_id`, `code`, `order_id`, `status` reserved|redeemed|released, timestamps) — partial unique as in §6.2
- **payment_attempts** (`id`, `order_id`, `outcome`, `decline_reason`, `amount_minor`, `late`, `provider_reference`, `created_at`)
- **refunds** (`id`, `order_id`, `amount_minor`, `status`, `attempts`, `failure_reason`, `provider_reference`, `requested_at`, `completed_at`) — partial unique (`order_id`) WHERE `status <> 'failed'`
- **notifications** (`id`, `order_id`, `type`, `status`, `attempts`, `last_error`, `sent_at`, `created_at`) — unique (`order_id`, `type`)
- **order_events** (`id`, `order_id`, `type`, `data` jsonb, `created_at`) — append-only (application never updates/deletes; a trigger rejects UPDATE/DELETE)
- **idempotency_keys** (`scope` = customer id + endpoint, `key`, `request_hash`, `response_status`, `response_body` jsonb, `created_at`) — PK (`scope`,`key`); purged after 24h by a daily job
- **dev_settings** (single row: `email_failure_rate`, `refund_failure_rate`) — read by the worker so settings work across instances
- pg-boss's own schema.

## 8. Architecture

### 8.1 Local (implemented)
```
Browser (React SPA) ──HTTP/JSON──► api (Fastify, stateless, N instances)
                                      │  use cases in transactions
                                      ▼
                                 PostgreSQL ◄── data + pg-boss queue tables
                                      ▲
                                      │  pg-boss: jobs, retries, DLQ, cron
                                 worker (N instances) ──SMTP──► Mailpit (simulated email)
                                      └── simulated payment/refund providers (in-process adapters)
```
- **api**: HTTP only. Validate (Zod) → resolve request context (customer) → call use case → map result/error. Never runs background work.
- **worker**: pg-boss handlers (one small file per queue) + cron schedules. Calls the same use cases as the API.
- Both are the same image/codebase with different entrypoints; both scale horizontally; neither holds in-memory state.
- **migrate**: one-off Compose service running migrations + seed before api/worker start.

Queues: `order.expire` (delayed, singleton per order) · `order.sweep-expired` (cron, every minute) · `notification.send` (+ `.dlq`) · `refund.process` (+ `.dlq`) · `maintenance.purge-idempotency-keys` (cron, daily).

### 8.2 Production (described, diagram in README as Mermaid)
CloudFront + S3 (SPA) → ALB → ECS Fargate **api** service (autoscale on CPU/requests) · ECS **worker** service (autoscale on queue depth) · RDS PostgreSQL Multi-AZ + RDS Proxy · SES (email) · Secrets Manager · CloudWatch/OpenTelemetry. Real auth (identity provider/JWT at the edge), real payment provider with **signed webhooks** → `recordPaymentOutcome`. Later: outbox → SQS/EventBridge if other services need order events.

README includes a table: **implemented** (api, worker, Postgres, pg-boss, Mailpit SMTP) · **simulated** (payment provider, refund provider, email failures, auth) · **needed for production** (auth/IdP, real providers + webhooks, managed DB/backups/PITR, secrets, observability/alerting, CI/CD, WAF).

### 8.3 Backend code structure (modular monolith, feature-first, functions over classes)
```
apps/api/src/        server.ts · app.ts (buildApp, used by tests) · plugins/ (request-context, errors, idempotency, rate-limit, security headers, health) · routes/ (customers, products, orders, dev)
apps/worker/src/     main.ts · queues.ts (names, options) · handlers/ (expire-order, sweep-expired-orders, send-notification, notification-dlq, process-refund, refund-dlq, purge-idempotency-keys)
packages/contracts/  Zod schemas for every request/response, status enums, error codes (browser-safe; no server deps)
packages/core/src/
  modules/
    orders/         domain/ (pricing.ts, coupon-eligibility.ts, order-transitions.ts) · use-cases/ (quote-order, create-order, expire-order, list-orders, get-order) · orders.repository.ts
    payments/       use-cases/ (attempt-payment, record-payment-outcome) · payment-provider.ts (interface + simulated impl)
    refunds/        use-cases/ (request-refund, process-refund, fail-refund) · refund-provider.ts
    notifications/  use-cases/ (enqueue-notification, send-notification, resend-notification, fail-notification) · templates/ · mailer.ts
    stock/          reservations.ts (reserve/release, ordered locking)
    coupons/        redemptions.ts (reserve/redeem/release)
    catalog/, customers/   read-only repositories (+ counter updates)
    events/         record-order-event.ts
  shared/           money.ts · clock.ts · errors.ts · transaction.ts (withTransaction + deadlock/serialization retry) · queue.ts (enqueue within tx) · config.ts (Zod-validated env) · logger.ts
  db/               migrations/ · seed/ (JSON fixtures) · types.ts
```
Rules (also in `CLAUDE.md`):
- Dependency direction: route/handler → use case → domain + repository. Domain is pure (no I/O, no clock).
- A use case is a function `(deps, input) => Promise<result>`; `deps = { db, clock, queue, mailer, providers, logger, config }` passed explicitly (no DI container).
- **Only `order-transitions.ts` changes statuses**, via guarded updates; it also records the event and updates counters.
- Typed domain errors with stable codes; mapped to HTTP status in one plugin.
- Files ≲150 lines, functions ≲40 lines; no classes where a function suffices.

### 8.4 API (prefix `/api/v1`; every state-changing call on orders — create, payment attempt, refund, resend — requires `Idempotency-Key` (cancel included); `/session` and `/orders/quote` change nothing and don't)
| Method & path | Purpose |
|---|---|
| `POST /session` `{email}` | Look up customer by email (auth stub). Returns profile + coupons + an opaque session token. Unknown email → `404 CUSTOMER_NOT_FOUND` (same code and status on `POST /orders`) |
| `GET /products` | Catalog with price in the caller's currency (or "not available") and availability |
| `POST /orders/quote` | Price a basket (lines, couponCode) without saving |
| `POST /orders` | `{email, lines, couponCode?, expectedTotalMinor}` → 201 order. Email must match the session customer (`403 EMAIL_MISMATCH`); unknown email → `404 CUSTOMER_NOT_FOUND` |
| `GET /orders?cursor&orderStatus&paymentStatus` | Caller's orders, cursor paginated (created_at, id) |
| `GET /orders/:id` | Full detail: lines, totals, statuses, attempts, refund, notifications, events, `expiresAt`, `allowedActions` |
| `POST /orders/:id/payment-attempts` `{outcome}` | Simulated payment |
| `POST /orders/:id/cancel` | Cancel an unpaid order |
| `POST /orders/:id/refunds` | Request full refund (202) |
| `POST /orders/:id/notifications/:nid/resend` | Resend a failed email |
| `POST /dev/orders/:id/expire`, `POST /dev/orders/:id/late-approval`, `PUT /dev/settings` | Dev panel only (§10.7) |
| `GET /healthz`, `GET /readyz` | Liveness / readiness (DB ping) |

`allowedActions` is computed server-side from the transition rules so the UI never duplicates business logic.

### 8.5 Frontend structure
```
apps/web/src/
  app/         router.tsx · providers.tsx (Mantine, QueryClient) · AppLayout.tsx (header: customer chip, basket count, Orders link, dev panel toggle in dev)
  api/         client.ts (fetch, session header, Zod-parse responses, idempotency key per user intent) · query-keys.ts · products.ts · orders.ts · session.ts (hooks)
  features/
    session/   EmailGate · useCustomerSession
    shop/      ProductsPage · ProductCard · BasketDrawer · useBasket (localStorage)
    checkout/  CheckoutPage · CouponField
    orders/    OrdersPage · OrderDetailPage · PaymentPanel · OrderActions · OrderTimeline · NotificationStatus
    dev/       DevPanel
  components/  MoneyText · StatusBadge · PriceSummary · OrderLinesTable · ExpiryCountdown · PageHeader · EmptyState · ErrorAlert · ConfirmAction · LoadingState
  lib/         format-money.ts (Intl.NumberFormat, minor units) · format-date.ts · status-presentation.ts (status → label + colour, single source)
```
Rules: pages compose; components render; hooks fetch. No `fetch` in components. Every page has loading, empty and error states. Component files ≲150 lines.

**Flow**: Email gate → Products ⇄ Basket drawer → Checkout (quote, coupon, email confirm) → Place order → Order detail (countdown, Approve/Decline, timeline, email status, refund) ⇄ Orders list. Header always offers Orders, Basket, Switch customer. After every action the next step is visible — no dead ends. Expired order offers "Reorder" (refills basket).

**UX rules** (Baymard/Stripe/Shopify research): coupon behind "Have a coupon?" link, applied coupon shown as removable line with saving; price summary always shows net, discount, VAT (with rate), total; errors name the cause and fix; payment decline keeps everything and offers one-click retry; countdown driven by server `expiresAt`, with screen-reader announcements only at 5 min and 1 min (`aria-live="polite"`); polling via TanStack Query `refetchInterval` that stops when no async work is pending; order list = cards on mobile, table on desktop; status filters.

## 9. Reliability

1. **Atomic state changes**: every use case runs in one DB transaction (`withTransaction`). State change + events + counters + job enqueue commit together or not at all.
2. **Guarded transitions**: compare-and-set `UPDATE … WHERE status = expected … RETURNING`. Zero rows ⇒ typed conflict error, never a silent overwrite. Uses DB `now()` for time comparisons.
3. **No lost work**: jobs live in Postgres, enqueued transactionally; survive API/worker restarts; at-least-once delivery.
4. **Idempotent handlers**: every handler re-reads state and exits if already done (expire on non-awaiting order, send on `sent` notification, refund on non-pending refund).
5. **Retries & DLQ**: exponential backoff + jitter, bounded attempts, DLQ handlers that record a visible `failed` state + event; resend/re-request paths exist.
6. **Safety nets**: expiry sweeper; daily idempotency purge.
7. **Concurrency**: atomic stock decrement; unique constraints for coupons, refunds, notifications; deterministic lock order; `withTransaction` retries on deadlock (40P01) / serialization (40001) up to 3 times.
8. **Timeouts**: Postgres `statement_timeout`; provider calls wrapped with timeouts; pg-boss `expireInSeconds` short for email/refund jobs.
9. **Graceful shutdown**: API `app.close()` drains requests; worker `boss.stop({ graceful: true })` finishes in-flight jobs. Readiness flips false on SIGTERM.
10. **Idempotent client**: the UI generates one idempotency key per user intent (not per retry). On network error/timeout of a payment/refund call it does **not** show failure — it shows "Checking status…" and re-fetches the order (ambiguous outcomes are normal in payments).
11. **Observability**: pino JSON logs, request id propagated into job payloads and logs; key events logged with order id; PII redacted. Production: metrics on queue depth, DLQ size, expiry lag; alerts on DLQ growth.
12. **Configuration**: env validated at startup with Zod; process refuses to start on invalid config.

## 10. Security

1. **Auth seam** (auth is out of scope §6): `POST /session` exchanges email for an opaque, random session token stored server-side (table or signed token — builder's call), sent as `Authorization: Bearer`. A `request-context` plugin resolves the customer; all order endpoints are **scoped to that customer** (another customer's order → 404, not 403). In production this plugin is replaced by real IdP/JWT verification with no change to use cases. README states clearly: *knowing an email is enough to act as that customer locally — acceptable only because auth is out of scope.*
2. **Server is the source of truth for money**: client sends product ids, quantities, coupon code, expected total — never prices. All pricing recomputed server-side.
3. **Input validation**: strict Zod schemas on every route (unknown fields rejected, integer bounds, string length limits, UUID formats); body size limit.
4. **Injection**: parameterised SQL via Kysely only (no string-built SQL); email templates escape all interpolated values (product names are data).
5. **Abuse**: `@fastify/rate-limit` (stricter on `/session` to slow email enumeration; generic error message); idempotency keys bound to customer + endpoint + request hash (same key, different body → `422 IDEMPOTENCY_KEY_REUSED`).
6. **Transport/headers**: `@fastify/helmet` security headers; CORS restricted to the web origin; production behind TLS.
7. **Dev endpoints**: `/dev/*` registered **only** when `NODE_ENV=development` and `DEV_TOOLS_ENABLED=true`; never in production builds.
8. **Data protection**: emails redacted in logs; no secrets in repo (`.env.example` only); errors never leak stack traces or SQL to clients.
9. **Integrity at the DB**: CHECK constraints on amounts, statuses and status pairs; append-only events table enforced by trigger — the database rejects invalid states even if code is wrong.
10. **Supply chain**: lockfile committed, `pnpm audit` in CI script, minimal dependencies.
11. Production notes: webhook signature verification, WAF, least-privilege DB roles (api/worker separate), encryption at rest, audit retention.

## 11. Testing (§8.5) — scenarios over coverage

- **Unit (pure domain)**: pricing incl. rounding edge cases (half-up at .5, IE 23%, mixed category coupon, 100% coupon); coupon eligibility matrix; transition table (every allowed/forbidden move); money helpers.
- **Integration (real Postgres via Testcontainers; use cases + API via `buildApp().inject`)**:
  - create order happy path; unknown email; product not priced in currency; out of stock vs backorder; quote-changed 409
  - **race**: N concurrent orders for the last unit → exactly one succeeds
  - **race**: two concurrent orders with the same single-use coupon → one succeeds
  - **race**: payment vs expiry at the boundary → exactly one wins; late approval triggers auto-refund
  - idempotent replay of create/pay/refund (same key → same response, no duplicates; same key + different body → 422)
  - expiry via handler and via sweeper: statuses, stock + coupon released, abandoned counter
  - customer cancellation: releases stock + coupon; cancel vs approve race → exactly one wins; later expiry job is a no-op
  - payment: decline then approve; counters; notification queued in same transaction (rollback test: failure mid-transaction leaves no job)
  - email: transient failure → retry → sent; permanent → DLQ → failed → resend → sent; handler re-run doesn't double-send
  - refund: success path; failure → DLQ → payment back to `paid`
  - access scoping: customer A cannot read/act on B's order
- **Clock**: injected `Clock` + DB-time; expiry tests set `expires_at` in the past rather than waiting; handlers invoked directly.
- **E2E (Playwright)**: email → basket → coupon → place → decline → approve → paid + email visible; one expiry via dev panel.

## 12. Deliverables (§8)

- `README.md`: overview, quick start (prereqs: Docker, Node 24, pnpm; `docker compose up` → URLs for web, API, Mailpit), demo script (what to click to see each feature), short summary of decisions/assumptions/limitations, links to the docs below.
- `docs/ARCHITECTURE.md` (§8.3, §8.4, §8.6 of the brief) — the reviewer-facing architecture document:
  - **Production architecture diagram** (Mermaid): components, infrastructure, responsibilities, communication and data flows.
  - **Local architecture diagram** (Mermaid) and how it maps to production.
  - **Component responsibilities** table (web, api, worker, Postgres/queue, mail, simulated providers).
  - **Key flows** as Mermaid sequence diagrams: create order (stock + coupon reservation + expiry job), payment (approve/decline, email enqueue), expiry (delayed job + sweeper + race), email delivery (retry → DLQ → resend), refund (async, failure, retry).
  - **Status model** diagram (order + payment statuses, allowed pairs).
  - **Implemented / simulated / needed for production** table.
  - **Key technical decisions** with reasons (Postgres-as-queue, Fastify, Kysely, modular monolith, two statuses, etc.) and the alternatives rejected.
  - **Reliability & security** summary (§9, §10 of this design).
  - **Production readiness** steps.
  Written alongside the code so diagrams match what was built; updated at the end of implementation.
- `docs/glossary.md`, `CLAUDE.md`, this design doc, `docs/ai-usage.md` (how AI was used across analysis, research, implementation, review; 3–5 real excerpts from this conversation — gap discovery, HMRC VAT research, the requirements trace that caught the merged-status mistake, comparison with Stripe/Shopify/Medusa/Saleor).
- Seed fixtures covering: GB/GBP, IE/EUR and GB/EUR customers; EUR-only and GBP-only products; out-of-stock with and without backorder; uncategorised product; valid, expired, category-scoped, uncategorised and 100% coupons.
- GitHub repo: created and pushed by the user.

## 13. Known limitations (to state in README)
- No real authentication — email alone identifies a customer locally.
- Payment confirmation is synchronous in the simulation; production would be asynchronous via webhooks.
- Full refunds only; no partial refunds or 14-day statutory cancellation workflow.
- No fulfilment/shipping; refund doesn't restock.
- Coupons single-use by assumption.
- Postgres as queue is right for this scale; very high throughput would move to a dedicated broker.
- Single currency per order; FX not supported.

## 14. Left to the builder
- Exact patch versions; Mantine theme details; email HTML layout.
- Session token storage mechanism (DB table vs signed token) as long as §10.1 holds.
- Retry delays/limits within the bounds above; pagination page size (default 20).
- Seed content beyond the cases listed in §12.
- Whether Playwright runs in Compose or on the host.
