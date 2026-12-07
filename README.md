# Fena Orders module

The **Orders module** of a UK/IE e-commerce shop, built for the Fena full-stack assessment. A customer signs in
with their email, builds a basket, applies a coupon, reviews a server-priced quote, places an order and simulates an
open-banking payment. They then get a confirmation email and can request a full refund. Unpaid orders expire after
10 minutes in the background, whether or not the browser is open.

- **Backend:** Node.js + TypeScript (Fastify API and a separate pg-boss worker), PostgreSQL 17.
- **Frontend:** React 19 + Vite + Mantine + TanStack Query.
- **Simulated:** payment provider, refund provider and auth. Email goes over real SMTP to Mailpit.
- **Repository:** _GitHub link to be added on hand-in_.

| Document | What's in it |
|---|---|
| [docs/architecture.md](docs/architecture.md) | Production and local diagrams, key flows, status model, decisions, reliability, security |
| [docs/glossary.md](docs/glossary.md) | The vocabulary used everywhere in code, database, API, UI and docs |
| [docs/superpowers/specs/2026-12-06-orders-module-design.md](docs/superpowers/specs/2026-12-06-orders-module-design.md) | The design: business rules, data model, API |
| [docs/ai-usage.md](docs/ai-usage.md) | How AI was used, with real excerpts (brief §8.7) |
| [CLAUDE.md](CLAUDE.md) | Project rules the code follows |

## Quick start

**Prerequisites:** Docker with Compose v2. Running the tests on the host also needs Node ≥ 22.12 and pnpm 12
(`corepack enable pnpm` picks up the pinned version from `package.json`).

```bash
docker compose up -d --build
# Is something already using port 5432 (e.g. a local Postgres)? Then:
POSTGRES_PORT=5433 docker compose up -d --build
```

You don't need a `.env` file: `docker-compose.yml` sets every variable itself. `.env.example` lists the variables
the API and worker read, in case you run them outside Docker.

| What | URL |
|---|---|
| Web app | http://localhost:5173 |
| API | http://localhost:3000/api/v1 (e.g. `GET /api/v1/readyz`) |
| Mailpit (email inbox) | http://localhost:8025 |

All published ports bind to `127.0.0.1`, so the stack isn't reachable from other machines.

Compose starts `postgres`, `mailpit`, a one-shot `migrate` (migrations + seed), `api`, `worker` (**2 replicas**,
to show jobs being shared between instances) and `web`.

- **Faster expiry for demos:** `ORDER_EXPIRY_MINUTES=1 docker compose up -d`.
- **Stop:** `docker compose down`. Add `-v` to delete the database too.

> **Demo configuration, not a production deployment.** The `api` and `worker` run with `NODE_ENV=development` and
> `DEV_TOOLS_ENABLED=true`, and the web image is built with the dev panel enabled, so the reviewer can expire
> orders and inject failures. The runtime images also include dev dependencies (TypeScript runs through `tsx`).

## Seed data

The brief says customers and products "are provided as initial data", but no data file came with it. We wrote our
own fixtures, `packages/core/src/db/seed/fixtures.json`, in the brief's §6.1/§6.2 shapes. The seed re-runs on every
`docker compose up` but only inserts missing customers and products, so stock, customer counters, orders and coupon
redemptions are kept. Run `docker compose down -v` to start again from the fixture values.

| Sign in as | Country / currency | Coupons | Good for |
|---|---|---|---|
| `alice@example.com` | GB / GBP (VAT 20%) | `WELCOME10` 10% all · `FURNITURE20` 20% furniture · `OLD5` expired · `FREEBIE` 100% | Coupons, a £0 order, the main flow |
| `bram@example.com` | IE / EUR (VAT 23%) | `ELEC15` 15% electronics · `SAVE12_5` 12.5% (fractional) | Irish VAT, EUR, a category coupon |
| `chloe@example.com` | GB / **EUR** | none | Currency and country that don't match |

| Product | Shows |
|---|---|
| Walnut Standing Desk (GBP only) · Linen Three-Seat Sofa (EUR only) | "Not available in EUR/GBP" |
| Ash Bookshelf (stock 0, backorder allowed) | "Backorder" badge; stock goes negative |
| Noise-Cancelling Headphones (stock 0, no backorder) | "Out of stock" |
| 27-inch 4K Monitor (stock 1) | "Only 1 left"; after one order it shows "Out of stock", and a second order gets `OUT_OF_STOCK` |
| Mechanical Keyboard (stock 10) · Fena Gift Card (stock 50) | Low enough to sell out in a demo; cards say "Only N left" at 5 or fewer |
| Fena Gift Card (no category) | Not discounted by category coupons |

## Demo script

Sign in at http://localhost:5173: type an email, or click one of the demo customers listed under the form (shown only in dev-tools builds, like the compose demo). Sign out from the account menu (your name, top right). The **Dev tools** button in the header opens the dev panel.

| Feature | What to do | What you should see |
|---|---|---|
| Catalog and pricing | Sign in as Alice | Prices in GBP; badges for "Backorder", "Out of stock" and "Not available" |
| Search and filters | Products page: type in **Search products**, pick a category, toggle **Available only** | The list narrows in the browser (the catalogue is one short list); "No products match" offers **Clear filters** |
| Basket and stock | Add the 27-inch 4K Monitor (stock 1), open **Basket**, change quantities | **+** stops at the stock level with "Only 1 left"; the product's **Add** button becomes "All stock in basket". Prices update in place (dimmed while re-pricing). Placing the order still re-checks stock on the server |
| Action feedback | Click **Add** on a product; then cancel or pay an order | **Add** briefly turns into "Added", and an "Added to basket" toast with **View basket** appears in the bottom-right corner (rapid adds replace it rather than stack). Order actions, placing an order and Reorder each confirm with a toast |
| Coupon and VAT | Add Oak Dining Chair + Mechanical Keyboard → **Basket** → **Checkout** → **Have a coupon?** → `furniture20` | Only the chair is discounted. VAT 20% is charged on the discounted net. `OLD5` shows an "expired" error |
| Place order | **Place order** | Order page: Pending / Awaiting payment, "Time left to pay" countdown, **Approve** / **Decline** |
| Declined, then paid | **Decline**, then **Approve** | The decline appears in the timeline and the payment stays retryable. Then Confirmed / Paid |
| Confirmation email | Wait a few seconds | Badge goes from "Email queued" to "Email sent"; the email is in Mailpit with lines, discount, VAT and total |
| Email retry → failed → resend | Dev tools → **Email failure rate** 100% → pay a new order. Once it shows "Email failed", set the rate to 0% → **Resend email** | Retries with backoff (5 retries, roughly 3–5 minutes), then "Email failed". The order stays Paid. Resend delivers it |
| Expiry | Place an order and leave it, or Dev tools → **Expire now** | Cancelled / Expired; stock and coupon released; **Reorder** refills the basket |
| Customer cancellation | Place an order → **Cancel order** → confirm | Cancelled / Payment cancelled; stock and coupon released at once |
| Late payment (beyond the brief) | Place an order → Dev tools → **Simulate late approval** (stands in for a provider webhook that arrives after expiry) | Approval recorded as late, then Cancelled / Refund pending → Refunded (automatic refund) |
| Approve too late | Hard to hit by hand (the page hides **Approve** when the countdown ends, and polling picks up the expiry within 2s); it happens with a slow browser clock. Covered by `payments.test.ts` and `OrderDetailPage.test.tsx` | The server refuses the approval before calling the payment provider (`409 INVALID_TRANSITION`); the page shows "This order has changed…" and refetches to Cancelled / Expired. Nothing is charged or refunded |
| Refund | On a paid order → **Request refund** → confirm | Refund pending → Refunded (order Cancelled); a refund email appears in Mailpit |
| Refund failure → retry | Dev tools → **Refund failure rate** 100% → **Request refund**. Wait for "Refund failed", set the rate to 0% → **Retry refund** | After 5 retries: Refund failed (the money is still held). Retry re-opens the same refund (same provider reference, so a refund the provider already paid can't be paid twice) and it succeeds |
| £0 order | Alice, coupon `FREEBIE` | Confirmed / Paid straight away with no payment step; the email is still sent. No **Request refund** (nothing was paid) |
| Orders list | Header → **Orders** (also in the account menu: **Orders**, **Basket**, **Sign out**) | Order and payment status filters, **Load more** pagination; cards on mobile, table on desktop |
| Two workers | `docker compose logs -f worker` | Jobs are handled by `worker-1` and `worker-2` |

### Restart resilience

Orders that expire while no worker is running are expired as soon as a worker comes back.

```bash
ORDER_EXPIRY_MINUTES=1 docker compose up -d          # (add POSTGRES_PORT=5433 if 5432 is taken)
# place an order in the UI (http://localhost:5173) and leave it unpaid, then:
docker compose stop worker                           # stops both worker replicas
# wait until the order's "Time left to pay" has passed (> 1 minute); it still shows Pending / Awaiting payment
docker compose start worker
# within 60s the order shows Cancelled / Expired (the minute sweep and the delayed expire job both catch it)
```

Observed (2026-12-06, UTC): order FN-000013 was created at 22:56:05 with `expiresAt` 22:57:05, and the workers were
stopped at 22:56:05. At 22:57:25, 20s past expiry with the workers still down, the API still returned
`pending / awaiting`. The workers started at 22:57:26. At 22:57:27 the order was `cancelled / expired` with an
`order_expired` event, about 1s after the restart.

## Running tests

```bash
corepack enable pnpm && pnpm install
pnpm lint && pnpm typecheck
pnpm test        # unit + integration; Testcontainers starts its own Postgres (Docker must be running)
```

`pnpm test` currently runs 406 tests: contracts 8, core 242, api 30, worker 6, web 120.

- **Domain unit tests:** pricing and rounding edge cases, coupon eligibility, every transition, allowed actions, money helpers.
- **Integration tests on real Postgres:**
  - races: 10 parallel orders for the last unit, two orders with one coupon, approve vs expiry at the boundary,
    cancel vs approve, the same idempotency key sent in parallel
  - idempotent replays, and transaction rollback that leaves no job behind
  - expiry through both the job and the sweeper
  - email retry → DLQ → resend
  - refund failure → retry (the same refund id reaches the provider), late provider success after the DLQ,
    provider timeouts
  - the reconciler re-enqueuing stuck refunds and notifications
  - one customer cannot see another's orders
- **API tests** use `buildApp().inject`. **Web tests** use Vitest + Testing Library.
- **Time:** tests never wait in real time. They inject a `Clock` or set `expires_at` in the past and call handlers directly.

**End-to-end (Playwright)** runs against the compose stack:

```bash
docker compose up -d --build
pnpm -F @fena/e2e install-browsers   # once: downloads Chromium
pnpm e2e
```

There are three specs: (a) coupon → decline → approve → confirmation email in Mailpit, (b) expiry from the dev panel →
Reorder, (c) refund. The last full run (2026-12-07, on the `fix/payment-hardening` stack) passed 3/3. Coupons are single-use and refunds don't restock, so before each
run the e2e global setup uses `psql` inside the compose `postgres` container to reset Alice's `WELCOME10` redemption
and top the Mechanical Keyboard and Fena Gift Card back up to their seed stock (10 and 50).

## Business assumptions

The brief leaves these open. Where we made a choice, it is marked *Assumption*. Details are in design §6.

- **VAT:** GB 20%, IE 23% (config `VAT_RATES`), on every product. VAT is charged on the **discounted** net, per line,
  rounded half-up (HMRC VAT Notice 700). Order totals are sums of the lines. All money is integer minor units.
- **Currency follows `orderCurrency` and VAT follows `deliveryCountry`.** Customers whose two don't match, e.g. GB + EUR,
  are allowed. *Assumption.*
- **Product with no price in the order currency:** it can't be ordered (`PRODUCT_NOT_PRICED_IN_CURRENCY`).
- **Coupons:** one per order, and it must be the customer's own and not expired. A category coupon discounts only
  matching lines; if no line matches, it's rejected. Fractional percentages are stored in basis points.
- **Coupons are single-use.** *Assumption*: the data has no usage field. The coupon is reserved when the order is
  created, redeemed on payment and released on expiry or cancellation. A refund does not restore it.
- **Stock:** reserved when the order is created and released on expiry or cancellation. Backorder products may go
  below zero. **A refund does not restock.** *Assumption*: we don't know the goods came back.
- **Customer counters** change in the same transaction as the status: → paid adds 1 to `completedOrdersCount`;
  → expired or customer-cancelled adds 1 to `abandonedOrdersCount`. Refunds change neither. *Assumption.*
- **Declined payments** are retryable until expiry. The payment status stays `awaiting` and the decline is recorded
  on a payment attempt (as Stripe, Shopify and Medusa do).
- **Customer cancellation** of an unpaid order. Added; the brief only says "perform available order-related actions".
- **£0 orders** (100% coupon) are confirmed immediately with no payment attempt.
- **Price-change protection:** `POST /orders` carries the total the customer saw. If it differs, the server returns
  `409 QUOTE_CHANGED` and the UI asks the customer to review again.
- **Refund failure:** after retries are exhausted the payment status is `refund_failed` and **Retry refund** is
  offered. Full refunds only.
- **Late payment auto-refund (beyond the brief).** An approval that the provider delivers after expiry or cancellation
  (a webhook, or one already in flight when the order expired) is recorded and refunded automatically, not dropped.
  Authorised open-banking payments generally can't be revoked. A customer *starting* a payment after `expires_at` (by
  DB time) is refused instead, before the provider is called.
- **£0 orders offer no refund:** nothing was paid, so there's nothing to return, and the order stays confirmed.
  *Assumption*: a £0 order can't be cancelled after it's confirmed either.

## Known limitations

- **No real authentication.** Knowing an email is enough to act as that customer locally. `POST /session` swaps the
  email for a 24h bearer token, and every order query is scoped to that customer. This is acceptable only because
  auth is out of scope.
- **Payment confirmation is synchronous** in the simulation. Real open banking confirms asynchronously through
  webhooks. Both paths would call the same `recordPaymentOutcome` use case.
- **Two concurrent approvals of one order with different idempotency keys** can drop the second one. The UI sends one
  key per intent. A webhook-era production system needs a refund for each extra approval.
- **Concurrent requests with the same idempotency key** for cancel, refund or resend can return
  `409 INVALID_TRANSITION` instead of a replay. The resulting statuses are still correct.
- **Concurrent deliveries of the same payment** (same key) can call the payment provider twice before one is
  recorded. Only one attempt is stored. Both calls carry the same idempotency key (`PaymentProvider.authorise`
  receives it), so a real provider charges once; the simulated provider ignores the key.
- **One shared rate-limit bucket for all browsers.** The API rate limit is per IP. Behind the compose `web` proxy
  every browser has the same IP, so they share one bucket (100/min, and 10/min on `POST /session`). `trustProxy` is
  not configured.
- **Rate-limit counters are per API instance (in memory).** With N API instances the effective limit is N× the
  configured one.
- **Provider calls are abandoned, not cancelled, on timeout** (`PROVIDER_TIMEOUT_MS`, default 20s). A timed-out call's
  result is ignored. The next refund retry uses the same refund id, so a real provider returns the earlier success
  instead of paying twice; `complete()` also accepts a success from a handler that outlived the DLQ. A timed-out
  payment authorisation that actually succeeded is only picked up if the customer retries (same key) or a webhook
  arrives (production). The simulated providers ignore those references.
- **pg-boss keeps the raw error of a failed job** in its own `pgboss.job` table. Our columns, events, logs and API
  responses mask email addresses, but that internal table is not rewritten.
- **e2e depends on the compose stack:** it resets Alice's `WELCOME10` redemption and tops up the stock of the products it buys with `psql` in its global setup.
- **The seed never updates existing customers or products.** A changed fixture value (price, stock) only applies
  to a fresh database (`docker compose down -v`).
- **Full refunds only.** There's no partial refund and no 14-day statutory cancellation workflow.
- **No fulfilment or shipping**, and a refund doesn't restock.
- **Coupons are single-use** by assumption.
- **One currency per order**, and no FX.
- **Postgres as the queue** is right at this scale. Very high throughput would move to a dedicated broker.
- **Not built yet:**
  - there's no CI pipeline (`pnpm audit` would run there)

## Production readiness

The production design is in [docs/architecture.md](docs/architecture.md#production-architecture). Before going live:

1. **Auth:**
   - real identity provider/JWT at the edge, replacing the `request-context` plugin; use cases don't change
   - remove the dev tools from the build
2. **Real payment and refund providers:**
   - signed, verified webhooks into `recordPaymentOutcome`
   - a refund for each extra approval
   - tune `PROVIDER_TIMEOUT_MS` to the provider's SLA, and confirm it honours the refund id / payment key as an
     idempotency reference
3. **Infrastructure:**
   - ECS Fargate services for `api` (scale on CPU/requests) and `worker` (scale on queue depth)
   - RDS PostgreSQL Multi-AZ with RDS Proxy, backups and PITR
   - CloudFront + S3 for the SPA; SES for email
4. **Secrets and data protection:**
   - Secrets Manager
   - least-privilege database roles (separate for the api and the worker)
   - encryption at rest; audit retention
5. **Edge:**
   - TLS, WAF
   - `trustProxy` with the forwarded client IP, so rate limits apply per client
   - rate-limit counters are per API instance (in-memory); use a shared store or edge/WAF limits in production
6. **Observability:**
   - OpenTelemetry traces and metrics: queue depth, DLQ size, expiry lag
   - alerts on DLQ growth and on reconciler re-enqueues (each one means a job was lost), with automated re-drive
7. **Delivery:**
   - CI/CD with lint, typecheck, tests, e2e and `pnpm audit`
   - slim runtime images (`pnpm deploy`, compiled JS)
   - migrations as a separate release step
8. **Later, only if other services need order events:** outbox → SQS/EventBridge.
