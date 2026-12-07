# Orders Module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Orders module (API + background worker + React UI) for a UK/IE shop: priced orders with VAT and coupons, simulated payments, 10-minute auto-expiry, reliable confirmation emails, full refunds, order management — plus the assessment's documentation deliverables.

**Architecture:** pnpm monorepo. `apps/api` (Fastify, HTTP only) and `apps/worker` (pg-boss handlers + cron) both call use cases in `packages/core` (pure domain + Kysely repositories). `packages/contracts` holds Zod schemas/enums shared with `apps/web` (React + Mantine + TanStack Query). PostgreSQL holds data and the pg-boss queue; jobs are enqueued in the same transaction as the state change.

**Tech Stack:** Node 24, TypeScript 5.9 strict, pnpm workspaces, Fastify 5, fastify-type-provider-zod, Zod 4, Kysely + pg, pg-boss 12 (exact pin), nodemailer, Mailpit, PostgreSQL 17, React 19, Vite, React Router, TanStack Query 5, Mantine, Vitest, Testcontainers, Testing Library, Playwright, Docker Compose.

**Spec:** `docs/superpowers/specs/2026-12-06-orders-module-design.md` (§ numbers below refer to it). Also binding: `docs/glossary.md`, `CLAUDE.md`.

## Global Constraints

- Every name follows `docs/glossary.md`; statuses, error codes, queue names are declared once in `packages/contracts` / `packages/core/src/shared/queue-names.ts` and imported everywhere else.
- Money: integers in minor units (`…Minor`), rates in basis points (`…Bp`); rounding only through `shared/money.ts` (half-up). No floats on money.
- VAT rates: `GB: 2000`, `IE: 2300` (config `VAT_RATES`). `ORDER_EXPIRY_MINUTES` default `10`.
- Quantity per line: integer 1–100. One coupon per order. Coupon codes matched case-insensitively after trimming (stored uppercase).
- Layering: route/handler → use case → domain (pure) + repository. Statuses change only via `packages/core/src/modules/orders/order-transitions.ts`.
- Use case signature: `(deps: Deps, input: X) => Promise<Y>`; no classes except `DomainError` and adapters where a library forces them.
- Files ≲150 lines, functions ≲40 lines; no `any`.
- Time comparisons for expiry use DB `now()`; domain code never calls `Date.now()`.
- Ports: Postgres 5432, API 3000, web 5173, Mailpit SMTP 1025 / UI 8025.
- API prefix `/api/v1`. Idempotency-Key required on: `POST /orders`, `POST /orders/:id/payment-attempts`, `POST /orders/:id/cancel`, `POST /orders/:id/refunds`, `POST /orders/:id/notifications/:nid/resend`.
- `/dev/*` routes registered only when `NODE_ENV=development` and `DEV_TOOLS_ENABLED=true`.
- Commit after each task with message ending `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Double-click / network retry on Place order or Approve** → exactly one order / one attempt; second response identical. Pinned in Task 11 (DB unique on idempotency key) and Task 13 (replay).
2. **Stale tab: customer clicks Approve after the countdown hit zero** (expiry job not yet run) → order expires, approval recorded as late, auto-refund starts; never `paid`. Pinned in Task 12.
3. **Basket changed under the customer** (price changed, stock gone, product unpriced in new currency after switching customer) → `QUOTE_CHANGED` / `OUT_OF_STOCK` / `PRODUCT_NOT_PRICED_IN_CURRENCY` naming the product; UI re-quotes instead of failing silently. Pinned in Task 11 and Task 17.
4. **Email typed with different case/whitespace** (`"  Alice@Example.COM "`) → same customer. Pinned in Task 13.
5. **Coupon typed in lowercase with spaces** (`" welcome10 "`) → matches `WELCOME10`. Pinned in Task 6.

---

## File Structure

```
package.json, pnpm-workspace.yaml, tsconfig.base.json, vitest.workspace.ts, .env.example, docker-compose.yml, Dockerfile
packages/contracts/src/  enums.ts · errors.ts · schemas/{session,products,quote,orders}.ts · index.ts
packages/core/src/
  shared/      money.ts · clock.ts · errors.ts · config.ts · logger.ts · transaction.ts · queue-names.ts · queue.ts · deps.ts
  db/          database.ts · types.ts · migrate.ts · migrations/0001_init.ts · seed/{fixtures.json,seed.ts}
  modules/
    catalog/      catalog.repository.ts · list-catalog.ts
    customers/    customers.repository.ts
    sessions/     create-session.ts · resolve-session.ts · sessions.repository.ts
    coupons/      redemptions.ts
    stock/        reservations.ts
    events/       record-order-event.ts
    orders/       domain/{pricing.ts,coupon-eligibility.ts,transition-rules.ts,allowed-actions.ts}
                  order-transitions.ts · orders.repository.ts · order-mapper.ts
                  use-cases/{quote-order,create-order,expire-order,cancel-order,list-orders,get-order,sweep-expired-orders}.ts
    payments/     payment-provider.ts · use-cases/{attempt-payment,record-payment-outcome}.ts
    refunds/      refund-provider.ts · use-cases/{request-refund,process-refund,fail-refund}.ts
    notifications/ mailer.ts · smtp-mailer.ts · templates/order-email.ts · use-cases/{enqueue-notification,send-notification,fail-notification,resend-notification}.ts
    idempotency/  idempotency.repository.ts
    dev/          dev-settings.repository.ts · use-cases/{force-expire,simulate-late-approval}.ts
  test/        db.ts (Testcontainers + reset) · factories.ts · deps.ts (test Deps)
apps/worker/src/ main.ts · register-queues.ts · handlers/*.ts
apps/api/src/    server.ts · app.ts · plugins/{request-context,errors,idempotency,security,health}.ts · routes/{session,products,orders,dev}.ts
apps/web/src/    (per spec §8.5)
e2e/             playwright.config.ts · checkout.spec.ts
docs/            ARCHITECTURE.md · ai-usage.md ; README.md
```

---

### Task 1: Monorepo scaffold, tooling, local infrastructure, contracts

**Files:**
- Create: root `package.json` (scripts: `build`, `test`, `lint`, `typecheck`, `dev`), `pnpm-workspace.yaml` (`apps/*`, `packages/*`), `tsconfig.base.json` (strict, `noUncheckedIndexedAccess`, ES2023, NodeNext), `vitest.workspace.ts`, `.gitignore`, `.env.example`, `.nvmrc` (`24`), `docker-compose.yml` (services `postgres:17`, `axllent/mailpit` only in this task), ESLint flat config with `max-lines: 150`, `max-lines-per-function: 40` (warn), `@typescript-eslint/no-explicit-any: error`.
- Create: `packages/contracts/src/enums.ts`, `errors.ts`, `schemas/*.ts`, `index.ts`
- Test: `packages/contracts/src/contracts.test.ts`

**Interfaces — Produces (exact):**
```ts
// enums.ts (each a z.enum + inferred type of the same name)
OrderStatus = ['pending','confirmed','cancelled']
PaymentStatus = ['awaiting','paid','expired','cancelled','refund_pending','refund_failed','refunded']
PaymentOutcome = ['approved','declined']
RefundStatus = ['pending','succeeded','failed']
NotificationStatus = ['queued','sent','failed']
NotificationType = ['order_confirmation','refund_confirmation']
CouponRedemptionStatus = ['reserved','redeemed','released']
Currency = ['GBP','EUR']; DeliveryCountry = ['GB','IE']; Category = ['furniture','electronics']
OrderAction = ['approve_payment','decline_payment','cancel','request_refund','retry_refund','resend_notification','reorder']
Availability = ['in_stock','backorder','out_of_stock','not_priced']
OrderEventType = ['order_created','payment_declined','payment_approved','payment_approved_late','order_expired',
  'order_cancelled','refund_requested','refund_succeeded','refund_failed','notification_queued','notification_sent',
  'notification_failed','notification_resent']
// errors.ts
ErrorCode = ['VALIDATION_FAILED','UNAUTHENTICATED','EMAIL_MISMATCH','CUSTOMER_NOT_FOUND','PRODUCT_NOT_FOUND',
  'PRODUCT_NOT_PRICED_IN_CURRENCY','OUT_OF_STOCK','COUPON_NOT_FOUND','COUPON_EXPIRED','COUPON_NOT_APPLICABLE',
  'COUPON_ALREADY_USED','QUOTE_CHANGED','ORDER_NOT_FOUND','NOTIFICATION_NOT_FOUND','INVALID_TRANSITION',
  'IDEMPOTENCY_KEY_REQUIRED','IDEMPOTENCY_KEY_REUSED','RATE_LIMITED','INTERNAL']
ERROR_HTTP_STATUS: Record<ErrorCode, number>  // 400 VALIDATION_FAILED, IDEMPOTENCY_KEY_REQUIRED; 401 UNAUTHENTICATED;
  // 403 EMAIL_MISMATCH; 404 *_NOT_FOUND; 409 OUT_OF_STOCK, COUPON_ALREADY_USED, QUOTE_CHANGED, INVALID_TRANSITION;
  // 422 PRODUCT_NOT_PRICED_IN_CURRENCY, COUPON_EXPIRED, COUPON_NOT_APPLICABLE, IDEMPOTENCY_KEY_REUSED; 429 RATE_LIMITED; 500 INTERNAL
ErrorResponse = z.object({ error: z.object({ code: ErrorCode, message: z.string(), details: z.record(z.string(), z.unknown()).optional() }) })
```
Schemas (all `.strict()`; field names exactly):
- `session.ts`: `SessionRequest {email: string(max 254)}`; `CouponDto {code, expired, discountBp, category: Category|null, available: boolean}`; `CustomerDto {id, name, email, deliveryCountry, orderCurrency: Currency, vatRateBp, coupons: CouponDto[]}`; `SessionResponse {token, customer: CustomerDto}`.
- `products.ts`: `ProductDto {id, name, shortDescription, category: Category|null, currency, priceMinor: number|null, inStock: number, availability: Availability}`; `ProductListResponse {items: ProductDto[]}`.
- `quote.ts`: `LineInput {productId: string, quantity: int 1..100}`; `QuoteRequest {lines: LineInput[] (min 1, max 50), couponCode?: string(max 50)}`; `QuoteLineDto {productId, productName, category, unitPriceMinor, quantity, subtotalMinor, discountMinor, netMinor, vatMinor, totalMinor}`; `QuoteDto {currency, vatRateBp, couponCode: string|null, couponBp: number|null, lines: QuoteLineDto[], subtotalMinor, discountMinor, netMinor, vatMinor, totalMinor}`.
- `orders.ts`: `CreateOrderRequest = QuoteRequest.extend({email, expectedTotalMinor: int ≥0})`; `OrderSummaryDto {id, reference, createdAt, currency, totalMinor, orderStatus, paymentStatus}`; `OrderListQuery {cursor?: string, orderStatus?, paymentStatus?, limit?: int 1..50 default 20}`; `OrderListResponse {items, nextCursor: string|null}`; `PaymentAttemptDto {id, outcome, declineReason: string|null, amountMinor, late, createdAt}`; `RefundDto {id, status, amountMinor, attempts, failureReason: string|null, requestedAt, completedAt: string|null}`; `NotificationDto {id, type, status, attempts, lastError: string|null, sentAt: string|null}`; `OrderEventDto {id, type: OrderEventType, data: record, createdAt}`; `OrderDetailDto = OrderSummaryDto + {deliveryCountry, vatRateBp, couponCode, couponBp, lines: QuoteLineDto[], subtotalMinor, discountMinor, netMinor, vatMinor, expiresAt, paidAt, cancelledAt, paymentAttempts, refunds, notifications, events, allowedActions: OrderAction[]}`; `PaymentAttemptRequest {outcome: PaymentOutcome}`. Timestamps are ISO strings.

- [ ] **Step 1: Write failing test** `contracts.test.ts`: `PaymentStatus.options` equals the 7 values above in order; `ERROR_HTTP_STATUS.QUOTE_CHANGED === 409`, `.COUPON_NOT_APPLICABLE === 422`, `.EMAIL_MISMATCH === 403`; `QuoteRequest.safeParse({lines:[{productId:'p',quantity:0}]}).success === false`; `quantity:101` fails; unknown field `{lines:[...], price: 1}` fails.
- [ ] **Step 2: Run** `pnpm -F @fena/contracts test` → FAIL (module not found).
- [ ] **Step 3: Implement** scaffold + contracts as specified.
- [ ] **Step 4: Run** `pnpm install && pnpm -F @fena/contracts test && pnpm typecheck && docker compose up -d postgres mailpit` → tests PASS, typecheck clean, `docker compose ps` shows both healthy (add healthchecks: `pg_isready`; mailpit HTTP `/livez`).
- [ ] **Step 5: Commit** `chore: scaffold monorepo, local infra and shared contracts`.

---

### Task 2: Core shared kernel (money, clock, errors, config, logger)

**Files:** Create `packages/core/src/shared/{money,clock,errors,config,logger}.ts`; Test `packages/core/src/shared/money.test.ts`, `config.test.ts`.

**Interfaces — Produces:**
```ts
roundHalfUp(numerator: number, denominator: number): number   // non-negative safe integers only; throws RangeError otherwise
applyBp(amountMinor: number, bp: number): number               // roundHalfUp(amountMinor * bp, 10_000)
percentToBp(percent: number): number                           // Math.round-half-up(percent * 100); 12.5 → 1250
interface Clock { now(): Date }; systemClock: Clock; fixedClock(date: Date): Clock
class DomainError extends Error { constructor(code: ErrorCode, message: string, details?: Record<string, unknown>) ; code; details }
interface Config { nodeEnv: 'development'|'test'|'production'; port: number; databaseUrl: string; webOrigin: string;
  orderExpiryMinutes: number; vatRatesBp: Record<DeliveryCountry, number>; smtp: {host: string; port: number; from: string};
  devToolsEnabled: boolean; logLevel: string }
loadConfig(env: NodeJS.ProcessEnv): Config   // Zod-validated; throws listing invalid keys
createLogger(config: Config): pino.Logger    // redact: ['*.email','email','req.headers.authorization']
```
- [ ] **Step 1: Write failing tests:** `applyBp(1000, 2000) === 200`; `applyBp(25, 2000) === 5`; half-up at .5: `applyBp(5, 1000) === 1` (0.5 → 1), `applyBp(4, 1250) === 1` (0.5 → 1), `applyBp(3, 1000) === 0` (0.3 → 0); `roundHalfUp(-1, 2)` throws `RangeError`; `percentToBp(12.5) === 1250`; `loadConfig({DATABASE_URL:'postgres://x'}).orderExpiryMinutes === 10` and `.vatRatesBp` equals `{GB:2000, IE:2300}`; `loadConfig({})` throws mentioning `DATABASE_URL`.
- [ ] **Step 2: Run** `pnpm -F @fena/core test shared` → FAIL.
- [ ] **Step 3: Implement.** `roundHalfUp` uses integer arithmetic: `Math.floor((2 * n + d) / (2 * d))`; assert `Number.isSafeInteger` on inputs and `n*2+d`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(core): money, clock, errors, config, logger`.

---

### Task 3: Database schema, migrations, test harness, seed fixtures

**Files:** Create `packages/core/src/db/{database.ts,types.ts,migrate.ts,migrations/0001_init.ts,seed/fixtures.json,seed/seed.ts}`, `packages/core/src/shared/transaction.ts`; `packages/core/test/{db.ts,factories.ts}`; Test `packages/core/src/db/schema.test.ts`, `shared/transaction.test.ts`.

**Interfaces — Produces:**
```ts
type Db = Kysely<Database>; type Trx = Transaction<Database>
createDb(databaseUrl: string): Db                     // pg Pool max 20, statement_timeout 5000
migrateToLatest(db: Db): Promise<void>
seed(db: Db, fixtures?: SeedFixtures): Promise<void>  // idempotent upsert by id
withTransaction<T>(db: Db, fn: (trx: Trx) => Promise<T>, opts?: { retries?: number }): Promise<T>  // retries 40P01/40001, default 3
// test/db.ts
startTestDb(): Promise<{ db: Db; url: string; stop(): Promise<void> }>  // @testcontainers/postgresql postgres:17, migrated; one per test file
resetDb(db: Db): Promise<void>                        // TRUNCATE all app tables RESTART IDENTITY CASCADE
// test/factories.ts
createCustomer(db, overrides?: Partial<NewCustomer> & { coupons?: NewCoupon[] }): Promise<CustomerRow>
createProduct(db, overrides?: Partial<NewProduct>): Promise<ProductRow>
createOrderFixture(db, input: { customerId: string; lines: { productId: string; quantity: number; unitPriceMinor: number }[];
  orderStatus?: OrderStatus; paymentStatus?: PaymentStatus; expiresAt?: Date; currency?: Currency }): Promise<OrderRow>
  // inserts a consistent order + lines (GB 2000 bp, no coupon) directly — lets Tasks 7–10 test without createOrder
```
Migration `0001_init` creates every table in spec §7 plus:
- `sessions (token_hash text PK, customer_id FK, created_at, expires_at)`
- `orders.idempotency_key text` with `UNIQUE (customer_id, idempotency_key)`; `payment_attempts.idempotency_key text` with `UNIQUE (order_id, idempotency_key)`
- sequence `order_reference_seq`; `orders.reference` default `'FN-' || lpad(nextval('order_reference_seq')::text, 6, '0')`
- `customers.email` stored lowercase+trimmed with `UNIQUE (email)`; `customer_coupons.code` stored uppercase
- CHECK `order_payment_status_pair` allowing exactly: (pending,awaiting) (confirmed,paid) (confirmed,refund_pending) (confirmed,refund_failed) (cancelled,expired) (cancelled,cancelled) (cancelled,refund_pending) (cancelled,refund_failed) (cancelled,refunded)
- CHECKs `net_minor = subtotal_minor - discount_minor`, `total_minor = net_minor + vat_minor`, all amounts ≥ 0, quantity 1–100, `discount_bp BETWEEN 1 AND 10000`
- partial unique indexes: `coupon_redemptions (customer_id, code) WHERE status IN ('reserved','redeemed')`; `refunds (order_id) WHERE status <> 'failed'`; unique `notifications (order_id, type)`
- indexes: `orders (customer_id, created_at DESC, id DESC)`; `orders (expires_at) WHERE payment_status = 'awaiting'`
- trigger on `order_events` raising on UPDATE/DELETE
- `dev_settings (id int PK CHECK id = 1, email_failure_rate numeric CHECK 0..1, refund_failure_rate numeric CHECK 0..1)` seeded with one row (0, 0)

Seed fixtures (`fixtures.json`, shape of brief §6.1/6.2 exactly, `discountPercentage` converted with `percentToBp` and codes uppercased by `seed.ts`): customers — Alice GB/GBP (coupons: `WELCOME10` 10% null, `FURNITURE20` 20% furniture, `OLD5` expired, `FREEBIE` 100% null), Bram IE/EUR (`ELEC15` 15% electronics, `SAVE12_5` 12.5% null), Chloe GB/EUR (no coupons); products — ≥8 covering: both prices; GBP-only; EUR-only; `inStock: 0` with backorder allowed; `inStock: 0` without; `inStock: 1` (race demo); `category: null`.

- [ ] **Step 1: Write failing tests** (`schema.test.ts`, using `startTestDb`): inserting an order with `(pending, paid)` throws a check violation; updating an `order_events` row throws; two `coupon_redemptions` rows `(c1,'WELCOME10','reserved')` → second throws unique violation, but `'released'` + `'reserved'` both insert; `orders.reference` of the first order is `'FN-000001'`; after `seed(db)` twice, customer count is 3 and Alice's `FURNITURE20` has `discount_bp = 2000`, Bram's `SAVE12_5` has `1250`. `transaction.test.ts`: `withTransaction` retries when `fn` throws an error with `code: '40P01'` the first time (called twice, returns value) and rethrows after `retries` exhausted.
- [ ] **Step 2: Run** `pnpm -F @fena/core test db transaction` → FAIL.
- [ ] **Step 3: Implement.** `types.ts` hand-written Kysely `Database` interface matching the migration (no codegen).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(core): schema, migrations, seed fixtures, transaction helper`.

---

### Task 4: Queue (pg-boss) with in-transaction enqueue — verify first

**Files:** Create `packages/core/src/shared/{queue-names.ts,queue.ts,deps.ts}`; `packages/core/test/deps.ts`; Test `packages/core/src/shared/queue.test.ts`.

**Interfaces — Produces:**
```ts
QUEUES = { orderExpire: 'order.expire', orderSweepExpired: 'order.sweep-expired', notificationSend: 'notification.send',
  notificationSendDlq: 'notification.send.dlq', refundProcess: 'refund.process', refundProcessDlq: 'refund.process.dlq',
  purgeIdempotencyKeys: 'maintenance.purge-idempotency-keys' } as const
type JobPayloads = { 'order.expire': {orderId: string; requestId?: string}; 'notification.send': {notificationId: string; requestId?: string};
  'refund.process': {refundId: string; requestId?: string}; /* dlq payloads identical to source */ }
interface Queue { send<N extends keyof JobPayloads>(trx: Trx, name: N, data: JobPayloads[N],
  options?: { startAfter?: Date; singletonKey?: string }): Promise<void> }
createBoss(config: Config): PgBoss                     // connectionString; schema 'pgboss'
ensureQueues(boss: PgBoss): Promise<void>              // createQueue for all; options below
createQueue(boss: PgBoss): Queue                       // boss.send(name, data, {...options, db: <trx adapter>})
interface Deps { db: Db; clock: Clock; queue: Queue; mailer: Mailer; paymentProvider: PaymentProvider;
  refundProvider: RefundProvider; logger: Logger; config: Config }   // Mailer (Task 9), RefundProvider (Task 10), PaymentProvider (Task 12): declare minimal interfaces here in shared/ports.ts and re-export from those modules
// test/deps.ts
createTestDeps(db: Db, url: string, overrides?: Partial<Deps>): Promise<Deps & { boss: PgBoss }>
```
Queue options: `notification.send` and `refund.process`: `retryLimit 5, retryDelay 5, retryBackoff true, retryDelayMax 300, expireInSeconds 60, deadLetter '<name>.dlq'`; `order.expire`: `retryLimit 5, retryBackoff true`; cron queues default.

- [ ] **Step 1: Verify the library API.** Install pg-boss (exact version). Read its `send` options for `db` and the adapter exports. Decide: use `fromKysely(trx)` if exported; otherwise implement `kyselyDb(trx): { executeSql(text, values) }` via `sql.raw`-free `trx.executeQuery(CompiledQuery.raw(text, values))`. Record the decision as a comment at the top of `queue.ts`.
- [ ] **Step 2: Write failing test** `queue.test.ts`: (a) `withTransaction(db, trx => queue.send(trx, 'order.expire', {orderId: X}))` → a row exists in `pgboss.job` with name `order.expire` and `data->>'orderId' = X`; (b) same but `fn` throws after `send` → no row; (c) `startAfter` = now+10min is stored as the job's `start_after` (±1s); (d) sending twice with the same `singletonKey` while the first is queued leaves one job (if policy requires `singleton`/`stately`, set it on `order.expire` and note it).
- [ ] **Step 3: Run** → FAIL. **Step 4: Implement.** **Step 5: Run** → PASS.
- [ ] **Step 6: Commit** `feat(core): transactional job enqueue on pg-boss`.

---

### Task 5: Pricing domain

**Files:** Create `packages/core/src/modules/orders/domain/pricing.ts`; Test `pricing.test.ts`.

**Interfaces — Produces:**
```ts
interface PricingLineInput { productId: string; productName: string; category: Category | null; unitPriceMinor: number; quantity: number }
interface PricingCoupon { code: string; discountBp: number; category: Category | null }
interface PricedLine extends PricingLineInput { subtotalMinor; discountMinor; netMinor; vatMinor; totalMinor: number }
interface PricedOrder { lines: PricedLine[]; subtotalMinor; discountMinor; netMinor; vatMinor; totalMinor: number }
priceOrder(lines: PricingLineInput[], vatRateBp: number, coupon: PricingCoupon | null): PricedOrder
isLineEligible(line: { category: Category | null }, coupon: PricingCoupon): boolean   // coupon.category null → true
```
Per-line algorithm exactly as spec §6.1 steps 1–5, via `applyBp`.

- [ ] **Step 1: Write failing tests:**
  - GB, no coupon: one line 1999 × 3 → subtotal 5997, VAT 1199 (5997×0.2 = 1199.4 → 1199), total 7196.
  - IE 2300, line 1000 × 1 → VAT 230, total 1230.
  - Category coupon `FURNITURE20` (2000 bp, furniture) on [furniture 5000×2, electronics 3000×1], GB → furniture line discount 2000, net 8000, VAT 1600; electronics discount 0, net 3000, VAT 600; order discount 2000, net 11000, VAT 2200, total 13200.
  - Half-up on discount: 12.5% coupon (1250 bp) on 4 × 1 → discount 1 (0.5 rounds up), net 3, VAT(2000) 1 (0.6 → 1).
  - 100% coupon → every total 0.
  - Order totals equal sums of line fields (property check over the cases above).
- [ ] **Step 2–4:** run (FAIL) → implement → run (PASS) with `pnpm -F @fena/core test pricing`.
- [ ] **Step 5: Commit** `feat(orders): line-level pricing with VAT on discounted net`.

---

### Task 6: Coupon eligibility, transition rules, allowed actions (pure)

**Files:** Create `orders/domain/{coupon-eligibility.ts,transition-rules.ts,allowed-actions.ts}`; Tests alongside.

**Interfaces — Produces:**
```ts
normalizeCouponCode(raw: string): string                      // trim + toUpperCase
type CouponCheck = { ok: true; coupon: PricingCoupon } | { ok: false; code: 'COUPON_NOT_FOUND'|'COUPON_EXPIRED'|'COUPON_NOT_APPLICABLE'|'COUPON_ALREADY_USED' }
checkCoupon(input: { code: string; customerCoupons: {code; expired; discountBp; category}[]; activeRedemptionCodes: string[];
  lineCategories: (Category|null)[] }): CouponCheck
type TransitionName = 'pay'|'expire'|'cancel'|'request_refund'|'late_payment_refund'|'refund_succeeded'|'refund_failed'
interface StatusPair { orderStatus: OrderStatus; paymentStatus: PaymentStatus }
TRANSITIONS: Record<TransitionName, { from: StatusPair[]; to: { orderStatus?: OrderStatus; paymentStatus: PaymentStatus } }>
  // pay:               [pending,awaiting] → confirmed/paid
  // expire:            [pending,awaiting] → cancelled/expired
  // cancel:            [pending,awaiting] → cancelled/cancelled
  // request_refund:    [confirmed,paid],[confirmed,refund_failed],[cancelled,refund_failed] → (order unchanged)/refund_pending
  // late_payment_refund:[cancelled,expired] → (unchanged)/refund_pending
  // refund_succeeded:  [confirmed,refund_pending],[cancelled,refund_pending] → cancelled/refunded
  // refund_failed:     [confirmed,refund_pending],[cancelled,refund_pending] → (unchanged)/refund_failed
ALLOWED_STATUS_PAIRS: StatusPair[]   // the 9 pairs of Task 3's CHECK
nextPair(from: StatusPair, t: TransitionName): StatusPair | null
allowedActions(input: { orderStatus; paymentStatus; expiresAt: Date; now: Date; notifications: { status: NotificationStatus }[] }): OrderAction[]
  // pending/awaiting & now < expiresAt → ['approve_payment','decline_payment','cancel']
  // paid → ['request_refund']; refund_failed → ['retry_refund']; expired|cancelled payment → ['reorder']
  // plus 'resend_notification' if any notification.status === 'failed'
```
- [ ] **Step 1: Write failing tests:** `normalizeCouponCode(' welcome10 ') === 'WELCOME10'`; `checkCoupon` returns `COUPON_NOT_FOUND` for a code not in the list, `COUPON_EXPIRED` for expired, `COUPON_ALREADY_USED` when code ∈ `activeRedemptionCodes`, `COUPON_NOT_APPLICABLE` for furniture coupon with only electronics/null lines, ok for null-category coupon with any lines. Transition table: for every `TransitionName` and every `ALLOWED_STATUS_PAIRS` element, `nextPair` result is either `null` or a member of `ALLOWED_STATUS_PAIRS` (closure test); `nextPair({pending,awaiting},'request_refund') === null`; `nextPair({cancelled,expired},'late_payment_refund')` → `{cancelled, refund_pending}`. `allowedActions` for pending/awaiting with `now >= expiresAt` → `[]`; with a failed notification on a paid order → `['request_refund','resend_notification']`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** `feat(orders): coupon eligibility, transition rules, allowed actions`.

---

### Task 7: Repositories, events, transitions applier, stock & coupon reservations

**Files:** Create `shared/ports.ts` (Mailer, PaymentProvider, RefundProvider interfaces exactly as in Tasks 9, 10, 12), `catalog/catalog.repository.ts`, `customers/customers.repository.ts`, `events/record-order-event.ts`, `stock/reservations.ts`, `coupons/redemptions.ts`, `orders/{orders.repository.ts,order-transitions.ts,order-mapper.ts}`; Tests `order-transitions.test.ts`, `reservations.test.ts`.

**Interfaces — Produces:**
```ts
findCustomerByEmail(db: Db|Trx, email: string): Promise<CustomerWithCoupons | null>   // normalizes email
findCustomerById(db, id): Promise<CustomerWithCoupons | null>
findProductsByIds(db, ids: string[]): Promise<ProductRow[]>; listProducts(db): Promise<ProductRow[]>
recordOrderEvent(trx: Trx, orderId: string, type: OrderEventType, data?: Record<string, unknown>): Promise<void>
reserveStock(trx: Trx, lines: { productId: string; productName: string; quantity: number }[]): Promise<void>  // ascending productId; throws DomainError OUT_OF_STOCK {productId, productName}
releaseStock(trx: Trx, orderId: string): Promise<void>      // adds back order_lines quantities
reserveCoupon(trx, { customerId; code; orderId }): Promise<void>  // unique violation (23505) → DomainError COUPON_ALREADY_USED
redeemCoupon(trx, orderId): Promise<void>; releaseCoupon(trx, orderId): Promise<void>   // no-op if none
activeRedemptionCodes(db, customerId): Promise<string[]>
applyTransition(trx: Trx, input: { orderId: string; transition: TransitionName;
  timeGuard?: 'before_expiry' | 'at_or_after_expiry'; event: { type: OrderEventType; data?: Record<string, unknown> } }): Promise<OrderRow | null>
  // single UPDATE … SET order_status, payment_status, updated_at=now(), paid_at/cancelled_at as applicable
  //   WHERE id=$1 AND (order_status, payment_status) IN (<from pairs>) [AND expires_at > now() | <= now()] RETURNING *
  // on success: recordOrderEvent; counters: pay → completed_orders_count+1; expire|cancel → abandoned_orders_count+1
  // returns null when 0 rows (caller decides)
getOrderRow(db, orderId, customerId?): Promise<OrderRow | null>
loadOrderDetail(db: Db|Trx, input: { orderId: string; customerId?: string; now: Date }): Promise<OrderDetailDto>   // ORDER_NOT_FOUND if missing or not owned
toOrderDetailDto(rows: { order; lines; attempts; refunds; notifications; events }, now: Date): OrderDetailDto  // order-mapper.ts
```
- [ ] **Step 1: Write failing tests:** `applyTransition` pay on pending/awaiting with `timeGuard:'before_expiry'` and `expires_at` in the future → returns row with confirmed/paid, `paid_at` set, customer `completed_orders_count` +1, one `payment_approved` event; same call again → `null`, counter unchanged. With `expires_at` in the past → `null`. Expire with `'at_or_after_expiry'` → cancelled/expired and abandoned +1. `reserveStock` on product with `in_stock 1` and quantity 2, no backorder → `OUT_OF_STOCK` with `productName`; with backorder → `in_stock = -1`. **Race:** 10 parallel `withTransaction(reserveStock qty 1)` against `in_stock 1` → exactly 1 fulfilled, 9 rejected `OUT_OF_STOCK`, final `in_stock 0`. **Race:** 2 parallel `reserveCoupon` same code → one `COUPON_ALREADY_USED`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** `feat(core): repositories, guarded transitions, stock and coupon reservations`.

---

### Task 8: Sessions and catalog use cases

**Files:** Create `sessions/{sessions.repository.ts,create-session.ts,resolve-session.ts}`, `catalog/list-catalog.ts`; Tests alongside.

**Interfaces — Produces:**
```ts
createSession(deps: Deps, input: { email: string }): Promise<SessionResponse>   // 32 random bytes base64url; store sha256; 24h; CUSTOMER_NOT_FOUND
resolveSession(deps: Deps, token: string): Promise<CustomerWithCoupons>          // UNAUTHENTICATED if missing/expired
toCustomerDto(customer, activeCodes: string[], vatRatesBp): CustomerDto           // available = !expired && !activeCodes.includes(code)
listCatalog(deps: Deps, customer: { orderCurrency: Currency }): Promise<ProductListResponse>
  // priceMinor from price_gbp_minor/price_eur_minor; availability: not_priced if null price; in_stock if inStock>0; backorder if allow; else out_of_stock
```
- [ ] **Step 1: Write failing tests:** `createSession` for `"  Alice@Example.COM "` returns Alice (Review Focus 4); unknown email → `CUSTOMER_NOT_FOUND`; `resolveSession` with returned token → Alice; with a random token → `UNAUTHENTICATED`; with an expired session row → `UNAUTHENTICATED`. `listCatalog` for EUR customer marks the GBP-only product `not_priced`, `inStock 0` + backorder → `backorder`.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(core): session auth stub and customer catalog`.

---

### Task 9: Notifications (email) with retry, DLQ and resend

**Files:** Create `notifications/{mailer.ts,smtp-mailer.ts,templates/order-email.ts}`, `notifications/use-cases/{enqueue-notification,send-notification,fail-notification,resend-notification}.ts`, `dev/dev-settings.repository.ts`; Tests alongside.

**Interfaces — Produces:**
```ts
interface MailMessage { to: string; subject: string; html: string; text: string; messageId: string }
interface Mailer { send(message: MailMessage): Promise<void> }
createSmtpMailer(config: Config): Mailer                          // nodemailer
withFailureInjection(mailer: Mailer, getRate: () => Promise<number>, random?: () => number): Mailer  // throws Error('Simulated SMTP 451 temporary failure')
getDevSettings(db): Promise<{ emailFailureRate: number; refundFailureRate: number }>; updateDevSettings(db, patch): Promise<void>
renderOrderEmail(detail: OrderDetailDto, type: NotificationType, customerName: string): { subject: string; html: string; text: string }
  // subjects: 'Order {reference} confirmed' / 'Refund for order {reference} completed'; all values HTML-escaped; amounts via Intl.NumberFormat('en-GB')
enqueueNotification(trx: Trx, queue: Queue, input: { orderId; type: NotificationType; requestId? }): Promise<void>
  // insert row queued (ON CONFLICT (order_id,type) DO NOTHING), event notification_queued, queue.send('notification.send', {notificationId}, {singletonKey: notificationId})
sendNotification(deps, input: { notificationId }): Promise<'sent' | 'skipped'>
  // if status sent → skipped; increment attempts; render; mailer.send({messageId: `<${id}@orders.local>`}); on error store last_error and rethrow (pg-boss retries)
  // on success: status sent, sent_at, event notification_sent
failNotification(deps, input: { notificationId; error: string }): Promise<void>       // DLQ handler: status failed, event notification_failed
resendNotification(deps, input: { customerId; orderId; notificationId }): Promise<OrderDetailDto>  // only from failed → queued, event notification_resent, enqueue; else INVALID_TRANSITION
```
- [ ] **Step 1: Write failing tests:** `renderOrderEmail` contains reference, each line's name × quantity, discount, `VAT (20%)`, total `£71.96`; product name `<b>x</b>` appears escaped. `sendNotification` with a fake mailer → `sent`, event recorded; second call → `skipped`, mailer called once. Mailer throwing → status stays `queued`, `attempts 1`, `last_error` set, error rethrown. `failNotification` → `failed`; `resendNotification` → `queued` + new job; resend when `sent` → `INVALID_TRANSITION`. `withFailureInjection` with rate 1 always throws, rate 0 never.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(notifications): durable confirmation emails with retry, DLQ and resend`.

---

### Task 10: Refunds

**Files:** Create `refunds/refund-provider.ts`, `refunds/use-cases/{request-refund,process-refund,fail-refund}.ts`; Tests alongside.

**Interfaces — Produces:**
```ts
interface RefundProvider { refund(input: { refundId: string; amountMinor: number; currency: Currency }): Promise<{ providerReference: string }> }
createSimulatedRefundProvider(getRate: () => Promise<number>, random?: () => number): RefundProvider  // throws on simulated failure
createRefundInTx(trx: Trx, queue: Queue, input: { orderId: string; amountMinor: number; requestId? }): Promise<string>  // inserts pending refund, event refund_requested, queue.send('refund.process', {refundId})
requestRefund(deps, input: { customerId; orderId }): Promise<OrderDetailDto>   // applyTransition('request_refund') else INVALID_TRANSITION; createRefundInTx(totalMinor)
processRefund(deps, input: { refundId }): Promise<'succeeded' | 'skipped'>
  // skip unless refund pending; attempts+1; provider.refund (error → store failure_reason, rethrow);
  // success tx: refund succeeded+completed_at+provider_reference, applyTransition('refund_succeeded'), event, enqueueNotification('refund_confirmation')
failRefund(deps, input: { refundId; error: string }): Promise<void>   // DLQ: refund failed, applyTransition('refund_failed')
```
- [ ] **Step 1: Write failing tests:** paid order → `requestRefund` → refund_pending, refund `pending`, job queued; second `requestRefund` → `INVALID_TRANSITION`. `processRefund` success → cancelled/refunded, refund `succeeded`, `refund_confirmation` notification queued, customer `completed_orders_count` unchanged, product stock unchanged. Provider throws → refund stays `pending`, `attempts 1`, rethrows. `failRefund` → payment `refund_failed`, `allowedActions` includes `retry_refund`; `requestRefund` again → new pending refund (partial unique allows it). Refund on pending/awaiting order → `INVALID_TRANSITION`.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(refunds): async full refunds with failure and retry`.

---

### Task 11: Quote and create-order use cases

**Files:** Create `orders/use-cases/{quote-order.ts,create-order.ts}`; Tests alongside.

**Interfaces — Produces:**
```ts
quoteOrder(deps: Deps, input: { customer: CustomerWithCoupons; request: QuoteRequest }): Promise<QuoteDto>
  // merge duplicate productIds (sum qty, re-validate ≤100); PRODUCT_NOT_FOUND; PRODUCT_NOT_PRICED_IN_CURRENCY {productId, productName};
  // coupon via checkCoupon (activeRedemptionCodes from DB); priceOrder
createOrder(deps: Deps, input: { customer: CustomerWithCoupons; request: CreateOrderRequest; idempotencyKey: string; requestId?: string }): Promise<OrderDetailDto>
```
`createOrder` in one `withTransaction`: normalize email, `EMAIL_MISMATCH` if ≠ session customer → quote (same logic) → `QUOTE_CHANGED {expectedTotalMinor, totalMinor}` if differs → insert order (expires_at = `now() + make_interval(mins => orderExpiryMinutes)`), lines → `reserveStock` → `reserveCoupon` → `order_created` event → if `totalMinor === 0`: `applyTransition('pay')`, `redeemCoupon`, enqueue confirmation (Task 9 `enqueueNotification`) — else `queue.send('order.expire', {orderId}, {startAfter: expiresAt, singletonKey: orderId})`. Unique violation on `(customer_id, idempotency_key)` → return the existing order's detail.

- [ ] **Step 1: Write failing tests:** happy path GB, 2 lines + `welcome10` (lowercase) → order pending/awaiting, totals match `priceOrder`, stock decremented, redemption `reserved`, `pgboss.job` has `order.expire` with `start_after ≈ expires_at`, `expires_at - created_at = 10 min`. EUR customer ordering GBP-only product → `PRODUCT_NOT_PRICED_IN_CURRENCY` with `productName`. `expectedTotalMinor` off by 1 → `QUOTE_CHANGED`, nothing persisted (no order, stock unchanged, no job). Same `idempotencyKey` twice (sequential and 2 parallel) → one order, both calls return same `id` (Review Focus 1). Duplicate product lines merged. `FREEBIE` 100% → order confirmed/paid immediately, no `order.expire` job, `notification.send` job present. Stock race at the use-case level: 5 parallel orders for the `inStock: 1` product → exactly one succeeds.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(orders): quote and create order with reservations and expiry job`.

---

### Task 12: Payments, expiry, cancellation, sweeper

**Files:** Create `payments/payment-provider.ts`, `payments/use-cases/{attempt-payment,record-payment-outcome}.ts`, `orders/use-cases/{expire-order,cancel-order,sweep-expired-orders,get-order,list-orders}.ts`; Tests alongside.

**Interfaces — Produces:**
```ts
interface PaymentProvider { authorise(input: { orderId: string; amountMinor: number; currency: Currency; outcome: PaymentOutcome }):
  Promise<{ outcome: PaymentOutcome; providerReference: string; declineReason: string | null }> }
createSimulatedPaymentProvider(): PaymentProvider   // declined → declineReason 'insufficient_funds'; reference 'sim_pay_' + uuid
attemptPayment(deps, input: { customerId: string; orderId: string; outcome: PaymentOutcome; idempotencyKey: string }): Promise<OrderDetailDto>
  // ORDER_NOT_FOUND unless owned; calls provider then recordPaymentOutcome
recordPaymentOutcome(deps, input: { orderId: string; outcome: PaymentOutcome; providerReference: string; declineReason: string|null; idempotencyKey: string }): Promise<void>
  // one transaction:
  //  declined: requires pending/awaiting & not expired else INVALID_TRANSITION; insert attempt; event payment_declined
  //  approved: applyTransition('pay','before_expiry') → attempt, redeemCoupon, enqueueNotification('order_confirmation')
  //    else if order awaiting & expires_at<=now(): expireOrderInTx then late path
  //    late path (payment status expired|cancelled): attempt late=true, event payment_approved_late,
  //      applyTransition('late_payment_refund') + create refund row + queue 'refund.process'   (reuse Task 10 `createRefundInTx`)
  //    else INVALID_TRANSITION
  //  unique (order_id, idempotency_key) violation → no-op
expireOrder(deps, input: { orderId: string }): Promise<'expired' | 'skipped'>   // applyTransition('expire','at_or_after_expiry') + releaseStock + releaseCoupon
expireOrderInTx(trx: Trx, orderId: string): Promise<boolean>
cancelOrder(deps, input: { customerId; orderId }): Promise<OrderDetailDto>       // applyTransition('cancel','before_expiry') else INVALID_TRANSITION; release stock + coupon
sweepExpiredOrders(deps): Promise<number>   // SELECT id … WHERE payment_status='awaiting' AND expires_at<=now() ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED → expireOrderInTx each
getOrder(deps, { customerId; orderId }): Promise<OrderDetailDto>                 // thin wrapper over loadOrderDetail (Task 7)
listOrders(deps, { customerId; query: OrderListQuery }): Promise<OrderListResponse>  // keyset on (created_at, id); cursor = base64url JSON
```
- [ ] **Step 1: Write failing tests:** decline then approve → confirmed/paid, 2 attempts, completed counter 1, coupon `redeemed`, `notification.send` job + notification row `queued`. Approve on order with `expires_at` in the past and payment still `awaiting` → order cancelled/refund_pending, attempt `late = true`, refund row `pending`, `refund.process` job, stock released, abandoned +1 (Review Focus 2). Approve on cancelled/cancelled → late path as well. **Race:** set `expires_at = now() + 200ms`, run `attemptPayment approved` and `expireOrder` in parallel after sleeping until boundary → final state is exactly one of {confirmed/paid} or {cancelled/refund_pending|expired}, never both events `payment_approved` and `order_expired` without `payment_approved_late`. **Race:** cancel vs approve in parallel → exactly one of cancelled/cancelled or confirmed/paid. `expireOrder` twice → second `'skipped'`, stock released once. `sweepExpiredOrders` with 3 overdue + 1 future → returns 3. `getOrder` for another customer → `ORDER_NOT_FOUND`. `listOrders` with 25 orders, limit 20 → 20 + cursor; second page 5 + `null`; filter `paymentStatus: 'paid'` works.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(orders): payments, expiry, cancellation, late-payment path, sweeper`.

---

### Task 13: API app

**Files:** Create `apps/api/src/{server.ts,app.ts}`, `plugins/{request-context,errors,idempotency,security,health}.ts`, `routes/{session,products,orders,dev}.ts`, `packages/core/src/modules/idempotency/idempotency.repository.ts`, `packages/core/src/modules/dev/use-cases/{force-expire,simulate-late-approval}.ts`; Tests `apps/api/test/*.test.ts` using `app.inject`.

**Interfaces — Produces:**
```ts
buildApp(deps: Deps): Promise<FastifyInstance>   // used by server.ts and tests; registers zod type provider, plugins, routes under /api/v1
// request-context: reads Authorization: Bearer <token> → request.customer (resolveSession); routes opt in via config { auth: true }
// errors: DomainError → ERROR_HTTP_STATUS[code] + ErrorResponse; Zod → 400 VALIDATION_FAILED; rate-limit → 429; anything else → 500 INTERNAL (no stack)
// idempotency: routes with config { idempotent: true } require Idempotency-Key (≤100 chars) else 400 IDEMPOTENCY_KEY_REQUIRED;
//   scope = `${customerId}:${routerPath}`; request_hash = sha256(JSON body + params);
//   lookup → same hash: replay stored status+body (header Idempotent-Replayed: true); different hash → 422 IDEMPOTENCY_KEY_REUSED;
//   onSend for 2xx → insert ON CONFLICT DO NOTHING
// security: @fastify/helmet, @fastify/cors (origin config.webOrigin), @fastify/rate-limit (global 100/min; /session 10/min), bodyLimit 64kb
// health: GET /healthz → {status:'ok'}; GET /readyz → DB `select 1`, 503 while shutting down
forceExpire(deps, { orderId }): sets expires_at = now() then expireOrder
simulateLateApproval(deps, { orderId }): sets expires_at = now() (if awaiting) then recordPaymentOutcome approved with generated idempotency key
```
Routes (status codes): `POST /session` 200 · `GET /products` 200 (auth) · `POST /orders/quote` 200 (auth) · `POST /orders` 201 (auth, idempotent) · `GET /orders` 200 · `GET /orders/:id` 200 · `POST /orders/:id/payment-attempts` 200 (idempotent) · `POST /orders/:id/cancel` 200 (idempotent) · `POST /orders/:id/refunds` 202 (idempotent) · `POST /orders/:id/notifications/:nid/resend` 202 (idempotent) · dev: `POST /dev/orders/:id/expire`, `POST /dev/orders/:id/late-approval`, `GET|PUT /dev/settings` (no customer scoping; registered only per Global Constraints). `server.ts`: `listen`, SIGTERM → mark not ready, `app.close()`.

- [ ] **Step 1: Write failing tests:** session with `"  Alice@Example.COM "` → 200 (Review Focus 4); unknown → 404 `CUSTOMER_NOT_FOUND`. `GET /orders` without token → 401. Create order without `Idempotency-Key` → 400 `IDEMPOTENCY_KEY_REQUIRED`; same key + same body twice → identical 201 bodies, second has `Idempotent-Replayed: true`; same key + different body → 422. Bob's token on Alice's order → 404. Body with extra field `unitPriceMinor` → 400. `QUOTE_CHANGED` → 409 body `{error:{code:'QUOTE_CHANGED'}}`. `buildApp` with `nodeEnv:'production'` → `POST /dev/orders/x/expire` → 404. `/readyz` → 200. Full flow via inject: session → quote → create → payment declined → approved → detail `allowedActions` = `['request_refund']`.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(api): Fastify API with session scoping, idempotency, security and dev routes`.

---

### Task 14: Worker app

**Files:** Create `apps/worker/src/{main.ts,register-queues.ts}`, `handlers/{expire-order,sweep-expired-orders,send-notification,notification-dlq,process-refund,refund-dlq,purge-idempotency-keys}.ts`; Test `apps/worker/test/worker.test.ts`.

**Interfaces — Produces:**
```ts
registerQueues(boss: PgBoss, deps: Deps): Promise<void>
  // ensureQueues; work() each queue with batchSize 1 → handler(deps, job.data); handlers are 5–15 lines: call use case, log with requestId
  // schedule('order.sweep-expired', '* * * * *'); schedule('maintenance.purge-idempotency-keys', '0 3 * * *')
  // DLQ handlers: notification-dlq → failNotification; refund-dlq → failRefund (error text from job output if available, else 'retries exhausted')
purgeIdempotencyKeys(deps): Promise<number>   // deletes idempotency_keys older than 24h and expired sessions
// main.ts: loadConfig, createDb, boss.start(), build Deps (mailer = withFailureInjection(smtp, dev rate)), registerQueues; SIGTERM → boss.stop({ graceful: true, timeout: 30_000 }), db.destroy()
```
- [ ] **Step 1: Write failing test** (real boss in Testcontainers DB, `retryDelay` overridden to 1s, `ORDER_EXPIRY_MINUTES` irrelevant — set `expires_at` in the past): create order via use case, set `expires_at = now()`, start worker with a job `startAfter` already passed → within 10s order is cancelled/expired. Email with failure-injecting mailer rate 1 for first 2 calls then 0 → notification `sent` with `attempts 3`. Mailer always failing with `retryLimit` overridden to 1 → notification `failed` via DLQ within 15s. `purgeIdempotencyKeys` deletes a 25h-old key and keeps a 1h-old key.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(worker): job handlers, sweeper cron, DLQ handling, graceful shutdown`.

---

### Task 15: Web foundation — app shell, API client, shared components

**Files:** Create `apps/web` (Vite React TS), `src/app/{router.tsx,providers.tsx,AppLayout.tsx}`, `src/api/{client.ts,query-keys.ts,session.ts,products.ts,orders.ts}`, `src/lib/{format-money.ts,format-date.ts,status-presentation.ts}`, `src/components/{MoneyText,StatusBadge,PriceSummary,OrderLinesTable,ExpiryCountdown,PageHeader,EmptyState,ErrorAlert,ConfirmAction,LoadingState}.tsx`; Tests alongside (Vitest + Testing Library, jsdom).

**Interfaces — Produces:**
```ts
apiRequest<T>(path: string, opts: { method?; body?; schema: ZodType<T>; idempotencyKey?: string }): Promise<T>
  // base `/api/v1` (Vite proxy to :3000); Authorization from session storage; non-2xx → throws ApiError { status; code: ErrorCode; message; details }
class ApiError extends Error { status: number; code: ErrorCode | 'NETWORK'; details? }
useIdempotencyKey(): { key: string; reset(): void }      // one key per user intent; reset after success
formatMoney(amountMinor: number, currency: Currency): string    // Intl en-GB / en-IE; 7196 GBP → '£71.96', 1230 EUR → '€12.30'
statusPresentation: { order: Record<OrderStatus,{label;color}>; payment: Record<PaymentStatus,…>; refund; notification }
  // payment.awaiting → 'Awaiting payment'/yellow; paid → 'Paid'/green; expired → 'Expired'/gray; cancelled → 'Cancelled'/gray;
  // refund_pending → 'Refund pending'/blue; refund_failed → 'Refund failed'/red; refunded → 'Refunded'/violet
<StatusBadge kind="order"|"payment"|"refund"|"notification" status={…} />
<PriceSummary totals={{subtotalMinor,discountMinor,netMinor,vatMinor,totalMinor}} currency vatRateBp couponCode? />
<OrderLinesTable lines currency />   // Mantine Table ≥ sm, stacked cards < sm
<ExpiryCountdown expiresAt={iso} onExpired={() => void} />   // mm:ss; aria-live polite announces only at 5:00 and 1:00
<ErrorAlert error={unknown} onRetry? />  // maps ErrorCode → plain-English message + fix (table in file)
<ConfirmAction label confirmText onConfirm loading color? />
```
AppLayout header: brand, customer chip (name, currency) with "Switch customer", basket button with count, "Orders" link; mobile burger. Dev panel slot (Task 18).

- [ ] **Step 1: Write failing tests:** `formatMoney(7196,'GBP') === '£71.96'`, `formatMoney(1230,'EUR') === '€12.30'`; `statusPresentation` has an entry for every value of each enum (iterate `PaymentStatus.options`); `PriceSummary` renders 'VAT (20%)' for 2000 bp and hides the discount row when `discountMinor === 0`; `ExpiryCountdown` with fake timers shows `09:59` after 1s and calls `onExpired` at 0; `ErrorAlert` for `ApiError{code:'OUT_OF_STOCK', details:{productName:'Oak chair'}}` shows text containing 'Oak chair'.
- [ ] **Step 2–4:** FAIL → implement → PASS (`pnpm -F @fena/web test`). **Step 5: Commit** `feat(web): app shell, typed API client, shared components`.

---

### Task 16: Web — session and shop

**Files:** Create `src/features/session/{EmailGate.tsx,useCustomerSession.ts}`, `src/features/shop/{ProductsPage.tsx,ProductCard.tsx,BasketDrawer.tsx,useBasket.ts}`; Tests alongside.

**Interfaces — Produces:**
```ts
useCustomerSession(): { customer: CustomerDto | null; signIn(email): Promise<void>; signOut(): void; isLoading; error }
  // token + customer in sessionStorage; signOut clears basket too
useBasket(): { lines: { productId: string; quantity: number }[]; add(productId); setQuantity(productId, q); remove(productId); clear(); count: number }
  // localStorage key `basket:${customerId}`; quantity clamped 1..100
```
Routes: `/` → EmailGate when no session else redirect `/products`; `/products` (ProductsPage: responsive grid; card shows price via MoneyText or "Not available in EUR"; availability badge; Add disabled for `not_priced` and `out_of_stock`). BasketDrawer: lines with quantity steppers, remove, live quote via `POST /orders/quote` (debounced 300ms) shown in `PriceSummary`, "Checkout" button.

- [ ] **Step 1: Write failing tests:** EmailGate submitting unknown email shows the `CUSTOMER_NOT_FOUND` message from ErrorAlert; `useBasket.setQuantity(id, 150)` stores 100; ProductCard for `availability:'not_priced'` renders disabled Add and text 'Not available in EUR'.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(web): email gate, product catalog and basket`.

---

### Task 17: Web — checkout

**Files:** Create `src/features/checkout/{CheckoutPage.tsx,CouponField.tsx}`; Tests alongside.

Behaviour: route `/checkout`; shows `OrderLinesTable` + `PriceSummary` from the quote; email field prefilled with session email (required); `CouponField` is a "Have a coupon?" link expanding to input + Apply (Enter applies); applied coupon shown as removable chip with saving; available coupons listed as suggestions from `customer.coupons` where `available`. Place order → `POST /orders` with `expectedTotalMinor = quote.totalMinor` and the intent's idempotency key → navigate `/orders/:id`, clear basket. On `QUOTE_CHANGED`: re-fetch quote, show "Prices changed — please review" and keep the form. On `OUT_OF_STOCK` / `PRODUCT_NOT_PRICED_IN_CURRENCY`: ErrorAlert naming the product with a "Remove from basket" action. Empty basket → EmptyState linking to products.

- [ ] **Step 1: Write failing tests** (mock `apiRequest`): submitting sends `expectedTotalMinor` equal to the displayed quote total and an `Idempotency-Key`; double-clicking Place order sends one request (button disabled while pending) and both clicks reuse the same key; `QUOTE_CHANGED` triggers a new quote request and shows 'Prices changed' (Review Focus 3); invalid coupon shows 'expired' message for `COUPON_EXPIRED`.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(web): checkout with coupon and quote-change handling`.

---

### Task 18: Web — orders list, order detail, actions, timeline, dev panel

**Files:** Create `src/features/orders/{OrdersPage,OrderDetailPage,PaymentPanel,OrderActions,OrderTimeline,NotificationStatus}.tsx`, `src/features/dev/DevPanel.tsx`; Tests alongside.

Behaviour:
- `/orders`: filters (order status, payment status) as Mantine SegmentedControl/Select bound to URL query; cards on mobile, table on desktop (reference, date, total, two StatusBadges); "Load more" via `nextCursor`; EmptyState with link to products.
- `/orders/:id`: PageHeader (reference + both badges); `PaymentPanel` when actions include `approve_payment` — "Authorise in your bank app" with Approve / Decline and `ExpiryCountdown`; after decline shows "Payment declined — try again"; `PriceSummary`, `OrderLinesTable`; `OrderActions` renders **only** `allowedActions` (Cancel, Request refund, Retry refund, Resend email, Reorder → refills basket and navigates to checkout) using `ConfirmAction`; `NotificationStatus` shows each email status + attempts (e.g. "Retrying (attempt 2)"); `OrderTimeline` (Mantine Timeline) from `events`.
- Polling: `refetchInterval` returns 2000 while payment status ∈ {awaiting, refund_pending} or any notification `queued`, else `false`.
- Mutation network error/timeout (`ApiError.code === 'NETWORK'`): show "Checking payment status…" and refetch the order instead of an error.
- `DevPanel` (shown only if `import.meta.env.DEV` and `GET /dev/settings` succeeds): sliders for email/refund failure rate; on an order page: "Expire now", "Simulate late approval".

- [ ] **Step 1: Write failing tests:** with `allowedActions: ['request_refund']` only the Request refund button renders (no Approve/Cancel); with `['approve_payment','decline_payment','cancel']` the PaymentPanel and Cancel render; refetch interval function returns 2000 for awaiting and `false` for refunded; a NETWORK error on Approve shows 'Checking payment status' and triggers a refetch, not an error alert; timeline renders events in chronological order with human labels.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(web): orders list, order detail, actions, timeline and dev panel`.

---

### Task 19: Full Docker Compose, end-to-end tests

**Files:** Create `Dockerfile` (multi-stage; targets `api`, `worker`, `web`, `migrate`), update `docker-compose.yml` (services: postgres, mailpit, migrate (runs `migrateToLatest` + `seed`, `depends_on` postgres healthy), api ×1 and worker ×2 (`deploy.replicas: 2` to demonstrate multi-instance), web (Vite preview or nginx), all `depends_on` migrate `service_completed_successfully`), `apps/api/src/migrate-cli.ts`; `e2e/{playwright.config.ts,checkout.spec.ts}`.

- [ ] **Step 1: Write e2e spec** `checkout.spec.ts`: (a) sign in as Alice → add two products → checkout → apply `welcome10` → place order → Decline → see 'declined' → Approve → badges 'Confirmed'/'Paid' → email status becomes 'Sent' within 20s → Mailpit API `GET http://localhost:8025/api/v1/messages` contains subject `Order FN-` ; (b) place order → dev panel "Expire now" → badges 'Cancelled'/'Expired' and Reorder visible; (c) paid order → Request refund → 'Refunded' within 20s.
- [ ] **Step 2: Run** `docker compose up -d --build && pnpm e2e` → expect FAIL before compose wiring is complete, then fix until PASS.
- [ ] **Step 3: Verify restart resilience manually and record in README:** place order, `docker compose stop worker`, wait past `ORDER_EXPIRY_MINUTES=1`, `docker compose start worker` → order expires within 60s.
- [ ] **Step 4: Commit** `build: full compose stack and Playwright e2e`.

---

### Task 20: Documentation deliverables

**Files:** Create `README.md`, `docs/ARCHITECTURE.md`, `docs/ai-usage.md`.

- [ ] **Step 1: README.md** — sections: What this is; Quick start (prereqs Docker, Node 24, pnpm 10; `cp .env.example .env`; `docker compose up --build`; URLs: web http://localhost:5173, API http://localhost:3000/api/v1, Mailpit http://localhost:8025); Seed customers to try (emails + what each demonstrates); Demo script (each feature → what to click, incl. dev panel); Running tests (`pnpm test`, `pnpm e2e`); Business assumptions (spec §6 items marked *Assumption*, the missing seed data, GB+EUR allowed, single-use coupons, no restock on refund, counters, £0 orders, late-payment auto-refund as beyond the brief); Known limitations (spec §13); Production readiness (spec §8.2/§10.11 list); links to architecture, glossary, design, AI usage.
- [ ] **Step 2: docs/ARCHITECTURE.md** — exactly the contents listed in spec §12 (production + local Mermaid flowcharts, responsibilities table, five Mermaid sequence diagrams: create order, payment, expiry incl. race, email retry→DLQ→resend, refund; status diagram; implemented/simulated/needed table; decisions with rejected alternatives; reliability & security summary). Diagrams must match code (queue names from `QUEUES`, endpoints from routes).
- [ ] **Step 3: docs/ai-usage.md** — how AI was used per phase (requirements analysis, research, planning, implementation, review/verification) and 3–5 short real excerpts from the conversation: gap analysis of the brief; HMRC VAT-on-discount research; requirements trace that caught merged order/payment status; comparison with Stripe/Shopify/Medusa/Saleor; builder-check catching the `cancelled|paid` contradiction. Include what was verified/overridden by the engineer.
- [ ] **Step 4: Verify** — `pnpm lint && pnpm typecheck && pnpm test` all green; Mermaid renders (paste into GitHub preview or `npx @mermaid-js/mermaid-cli` render each block without error); every glossary term used in docs.
- [ ] **Step 5: Commit** `docs: README, architecture and AI usage`.
