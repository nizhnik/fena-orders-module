# Architecture

This document covers the architecture asked for in brief §8.3, §8.4 and §8.6. Terms follow
[glossary.md](glossary.md); the detailed rules are in the
[design](superpowers/specs/2026-12-06-orders-module-design.md). Every diagram was checked against the code:
queue names come from `packages/core/src/shared/queue-names.ts`, endpoints from `apps/api/src/routes/*`, statuses
from `packages/contracts/src/enums.ts`, and transitions from `packages/core/src/modules/orders/domain/transition-rules.ts`.

## Production architecture

Production is designed here but not built. The shape matches the local stack: a stateless API, a separate worker
tier and PostgreSQL as both the database and the job queue.

```mermaid
flowchart LR
  customer([Customer browser])
  subgraph edge[Edge]
    cf[CloudFront + WAF]
    s3[(S3: React SPA)]
    alb[Application Load Balancer]
  end
  subgraph compute[ECS Fargate]
    api["api service × N<br/>HTTP only, stateless<br/>autoscale on CPU / requests"]
    worker["worker service × N<br/>pg-boss handlers + cron<br/>autoscale on queue depth"]
  end
  subgraph data[Data]
    proxy[RDS Proxy]
    rds[("RDS PostgreSQL Multi-AZ<br/>orders data + pg-boss queue")]
  end
  idp[Identity provider / JWT]
  psp[Payment provider<br/>open banking]
  ses[Amazon SES]
  secrets[Secrets Manager]
  obs[CloudWatch / OpenTelemetry]

  customer --> cf
  cf -->|static assets| s3
  cf -->|/api/v1| alb --> api
  customer -.->|sign in| idp
  api -.->|verify token| idp
  api -->|SQL + enqueue jobs in the same transaction| proxy
  worker -->|fetch jobs, SQL| proxy
  proxy --> rds
  psp -->|signed webhooks| alb
  worker -->|refunds| psp
  worker -->|SMTP / API| ses
  api -.-> secrets
  worker -.-> secrets
  api -.->|logs, traces, metrics| obs
  worker -.->|queue depth, DLQ size, expiry lag| obs
```

**Data flow.**
- The browser talks only to the API.
- The API validates the request, resolves the customer and runs a use case in **one transaction**. Any background
  job (expiry, email, refund) is inserted into pg-boss's tables in that same transaction.
- Workers pull those jobs, call external providers outside any transaction, and record results through the same
  use cases.
- In production, payment results arrive as signed webhooks and go into `recordPaymentOutcome`, the use case the
  simulator calls today.
- If other services later need order events, add an outbox → SQS/EventBridge. Nothing needs it yet.

## Local architecture (implemented)

```mermaid
flowchart LR
  browser([Browser])
  subgraph compose[docker compose]
    web["web :5173<br/>vite preview + /api proxy"]
    api["api :3000<br/>Fastify, /api/v1"]
    worker1["worker-1<br/>pg-boss handlers + cron"]
    worker2["worker-2<br/>pg-boss handlers + cron"]
    migrate["migrate<br/>one-shot: migrations + seed"]
    pg[("postgres :5432<br/>orders data + pgboss schema")]
    mailpit["mailpit<br/>SMTP :1025 / UI :8025"]
  end
  sim["Simulated payment + refund providers<br/>in-process adapters"]

  browser --> web -->|/api| api
  browser -->|inbox| mailpit
  migrate --> pg
  api -->|SQL + in-transaction enqueue| pg
  worker1 & worker2 -->|jobs, SQL| pg
  worker1 & worker2 -->|SMTP| mailpit
  api -.->|authorise| sim
  worker1 & worker2 -.->|refund| sim
```

| Local | Production equivalent |
|---|---|
| `web` (vite preview + proxy) | CloudFront + S3; the ALB routes `/api` |
| `api` container | ECS `api` service behind an ALB |
| `worker` × 2 replicas | ECS `worker` service, autoscaled on queue depth |
| `postgres` container | RDS PostgreSQL Multi-AZ + RDS Proxy |
| `mailpit` | SES |
| `migrate` service | Migration step in the release pipeline |
| Simulated providers, `POST /session` email lookup | Real provider and webhooks; IdP/JWT |

## Component responsibilities

| Component | Responsibility | Never does |
|---|---|---|
| **web** (`apps/web`) | Email gate, catalog, basket (localStorage), checkout, order pages, dev panel. Sends one idempotency key per user intent. Renders the server's `allowedActions`. Polls while async work is pending | Compute prices, or decide which actions are allowed |
| **api** (`apps/api`) | Zod validation; session → customer; idempotency (`Idempotency-Key` bound to customer + route + body hash); rate limit, helmet, CORS; calls one use case; maps errors to HTTP in one plugin; `/healthz`, `/readyz` | Run background work (`supervise: false`, `schedule: false`) |
| **worker** (`apps/worker`) | One handler per queue; cron schedules (`order.sweep-expired` every minute, `maintenance.reconcile` every 5 minutes, `maintenance.purge-idempotency-keys` daily at 03:00); graceful stop (30s) | Hold state in memory |
| **core** (`packages/core`) | Use cases, pure domain (pricing, coupon eligibility, transition rules, allowed actions), repositories (Kysely SQL), `order-transitions.ts`, queue, config, logger | HTTP or framework concerns |
| **contracts** (`packages/contracts`) | Zod request/response schemas, status enums and error codes, shared by api and web | Depend on any server code |
| **PostgreSQL** | Source of truth. CHECK constraints on amounts and status pairs; partial unique indexes for coupons and refunds; append-only `order_events` (a trigger rejects UPDATE/DELETE); also hosts pg-boss | |
| **pg-boss** | Delayed jobs, retries with exponential backoff, DLQs, singleton keys, cron; safe with several workers | |
| **Mailpit** | Receives SMTP locally. Failures are injected by a mailer decorator whose rate comes from `dev_settings` | |
| **Simulated providers** | `PaymentProvider` returns the outcome the customer chose; `RefundProvider` fails at the `dev_settings` rate | |

### Queues (`QUEUES` in `packages/core/src/shared/queue-names.ts`)

| Queue | Trigger | Options | Handler |
|---|---|---|---|
| `order.expire` | Enqueued with the order, `startAfter = expiresAt` | policy `short`, singleton per order id, 5 retries | `expireOrder` |
| `order.sweep-expired` | Cron `* * * * *` | | Expires up to 100 due orders, each in its own transaction |
| `notification.send` | Enqueued with `→ paid` / refund success, and on resend | policy `short`, singleton per notification id, 5 retries with backoff (5s → max 300s), DLQ | `sendNotification` |
| `notification.send.dlq` | Retries exhausted | 10 retries with backoff (10s → max 300s) | `failNotification` → `failed` + event (only from `queued`) |
| `refund.process` | Enqueued with the refund request and with Retry refund (same refund id) | 5 retries with backoff, DLQ | `processRefund` |
| `refund.process.dlq` | Retries exhausted | 10 retries with backoff (10s → max 300s) | `failRefund` → refund `failed`, payment `refund_failed` |
| `maintenance.reconcile` | Cron `*/5 * * * *` | | Reconciler: re-enqueues `refund.process` / `notification.send` for refunds `pending` / notifications `queued` with no activity (`updated_at`) for 10 minutes |
| `maintenance.purge-idempotency-keys` | Cron `0 3 * * *` | | Deletes keys older than 24h and expired sessions |

### API (`/api/v1`)

| Method & path | Auth | Idempotency-Key | Use case |
|---|---|---|---|
| `POST /session` | — | — | `createSession` (email → 24h bearer token; 10 req/min) |
| `GET /products` | ✓ | — | `listCatalog` |
| `POST /orders/quote` | ✓ | — | `quoteOrder` |
| `POST /orders` → 201 | ✓ | required | `createOrder` |
| `GET /orders?cursor&orderStatus&paymentStatus` | ✓ | — | `listOrders` |
| `GET /orders/:id` | ✓ | — | `getOrder` (includes `allowedActions`) |
| `POST /orders/:id/payment-attempts` | ✓ | required | `attemptPayment` |
| `POST /orders/:id/cancel` | ✓ | required | `cancelOrder` |
| `POST /orders/:id/refunds` → 202 | ✓ | required | `requestRefund` |
| `POST /orders/:id/notifications/:nid/resend` → 202 | ✓ | required | `resendNotification` |
| `POST /dev/orders/:id/expire`, `POST /dev/orders/:id/late-approval`, `GET`/`PUT /dev/settings` | — | — | Registered only when `NODE_ENV=development` and `DEV_TOOLS_ENABLED=true` |
| `GET /healthz`, `GET /readyz` | — | — | Liveness; readiness (DB ping, `503` once SIGTERM arrives) |

## Key flows

### Create order (stock and coupon reservation, expiry job)

```mermaid
sequenceDiagram
  autonumber
  actor C as Customer
  participant W as web
  participant A as api
  participant DB as PostgreSQL
  C->>W: Checkout
  W->>A: POST /orders/quote {lines, couponCode}
  A->>DB: price lines (read-only)
  A-->>W: quote (subtotal, discount, net, VAT, total)
  C->>W: Place order
  W->>A: POST /orders {email, lines, couponCode, expectedTotalMinor} + Idempotency-Key
  A->>DB: idempotency record for (customer + route, key)?
  alt stored 2xx response
    A-->>W: replay stored response (Idempotent-Replayed: true)
  else new key
    Note over A,DB: createOrder: one transaction
    A->>DB: re-price, if total != expectedTotalMinor → 409 QUOTE_CHANGED
    A->>DB: INSERT order + lines (reference FN-…, expires_at = now() + 10 min)
    A->>DB: UPDATE products SET in_stock = in_stock − q WHERE in_stock >= q OR backorder (ascending id)
    A->>DB: INSERT coupon_redemptions 'reserved' (partial unique index → 409 COUPON_ALREADY_USED)
    A->>DB: INSERT order_event order_created
    alt total = 0 (100% coupon)
      A->>DB: transition pay, redeem coupon, queue notification.send
    else total > 0
      A->>DB: send order.expire (startAfter = expiresAt, singletonKey = orderId)
    end
    A->>DB: COMMIT, then store the 2xx response under the key
    A-->>W: 201 order detail (allowedActions)
  end
```

Any failure rolls back the whole transaction: no order, no reserved stock and no job. With the same key, two
parallel requests produce exactly one order. The loser hits the `(customer_id, idempotency_key)` unique constraint
and returns the winner's order.

### Payment (approve / decline, email enqueue)

```mermaid
sequenceDiagram
  autonumber
  actor C as Customer
  participant A as api
  participant P as PaymentProvider (simulated)
  participant DB as PostgreSQL
  C->>A: POST /orders/:id/payment-attempts {outcome} + Idempotency-Key
  A->>DB: load order scoped to customer (else 404)
  alt attempt with this key exists
    A-->>C: 200 current order (replay, provider not called)
  else not pending/awaiting, or expires_at <= DB now()
    A-->>C: 409 INVALID_TRANSITION (provider not called; details.expired when too late)
  else
    A->>P: authorise(amount, currency, outcome, idempotencyKey)
    Note right of A: no DB transaction is open during the provider call;<br/>bounded by PROVIDER_TIMEOUT_MS (20s)
    P-->>A: outcome + providerReference
    Note over A,DB: recordPaymentOutcome: one transaction, order row locked FOR UPDATE
    alt declined
      A->>DB: INSERT payment_attempt (declined) + event payment_declined
      Note over DB: payment stays awaiting (retryable until expiry)
    else approved and expires_at > now()
      A->>DB: transition pay: pending/awaiting → confirmed/paid (guarded UPDATE), event, completed +1
      A->>DB: INSERT payment_attempt, redeem coupon
      A->>DB: INSERT notification 'queued' + event, send notification.send
    else approved, but expiry/cancel won while the provider call was in flight
      A->>DB: expire first if still awaiting, then late path (see expiry)
    end
    A->>DB: COMMIT
    A-->>C: 200 order detail
  end
```

The response returns as soon as the transaction commits. The email is sent later by a worker, so a slow or failing
mail server can't delay or undo a payment (brief §7.3).

A customer can't *start* a payment on an order that is past `expires_at` by DB `now()`, even if a slow browser
clock still shows the Approve button: the request is refused before the provider is called, and the page refetches
the order. The late path below is only for an approval that was already in flight, or one delivered later by the
provider (a webhook in production; the dev panel's "Simulate late approval" today).

### Expiry (delayed job, sweeper, race with payment)

```mermaid
sequenceDiagram
  autonumber
  participant Q as pg-boss
  participant Wk as worker
  participant A as api (approve in a stale tab)
  participant DB as PostgreSQL
  Note over Q: order.expire becomes due at expiresAt
  Q->>Wk: order.expire {orderId}
  Wk->>DB: UPDATE orders SET cancelled/expired WHERE pending/awaiting AND expires_at <= now() RETURNING
  alt 1 row
    Wk->>DB: event order_expired, abandoned +1, release stock, release coupon (same transaction)
  else 0 rows (already paid, cancelled or expired)
    Note over Wk: no-op, so the job is idempotent
  end
  Note over Q,Wk: Safety net: cron order.sweep-expired every minute finds awaiting orders<br/>with expires_at <= now() (partial index), expiring each in its own transaction
  par Race at the deadline (approval already sent to the provider)
    A->>DB: pay: ... WHERE pending/awaiting AND expires_at > now()
  and
    Wk->>DB: expire: ... WHERE pending/awaiting AND expires_at <= now()
  end
  Note over DB: Both use DB now(), so the guards are disjoint and exactly one UPDATE matches
  alt payment lost the race
    A->>DB: INSERT payment_attempt late=true + event payment_approved_late
    A->>DB: transition late_payment_refund → cancelled/refund_pending, INSERT refund, send refund.process
  end
```

Expiry never depends on the browser, and a stopped worker only delays it: delayed jobs live in Postgres, and the
sweeper catches anything overdue once a worker is back (see the README's restart test). Instance clock skew doesn't
matter, because every time comparison uses the database's `now()`.

### Email delivery (retry → DLQ → resend)

```mermaid
sequenceDiagram
  autonumber
  participant Q as pg-boss
  participant Wk as worker
  participant DB as PostgreSQL
  participant M as Mailer (SMTP → Mailpit)
  participant A as api
  actor C as Customer
  Q->>Wk: notification.send {notificationId}
  Wk->>DB: short transaction: lock notification, if sent → skip, attempts + 1
  Wk->>M: send(order snapshot email, Message-ID from notification id)
  alt delivered
    Wk->>DB: status sent, sent_at, event notification_sent
  else SMTP failure
    Wk->>DB: last_error
    Wk-->>Q: throw → retry with exponential backoff + jitter (5 retries, max 300s apart)
  end
  Note over Q: retries exhausted
  Q->>Wk: notification.send.dlq
  Wk->>DB: status failed (unless already sent) + event notification_failed
  Note over DB: order and payment status are never touched
  C->>A: POST /orders/:id/notifications/:nid/resend + Idempotency-Key
  A->>DB: failed → queued + event notification_resent + send notification.send (one transaction)
  A-->>C: 202 order detail
  Note over Q: singletonKey = notification id, so a resend can't duplicate an in-flight send
  Note over Q,Wk: Reconciler (maintenance.reconcile, every 5 min): a notification still queued with no<br/>activity for 10 min (job lost, DLQ handler never finished) gets notification.send again
```

`last_error` (and a refund's `failure_reason`) is stored, logged and returned with email addresses masked
(`safeErrorText`): SMTP replies often quote the recipient.

### Refund (async, failure, retry, late success)

```mermaid
sequenceDiagram
  autonumber
  actor C as Customer
  participant A as api
  participant Q as pg-boss
  participant Wk as worker
  participant R as RefundProvider (simulated)
  participant DB as PostgreSQL
  C->>A: POST /orders/:id/refunds + Idempotency-Key
  alt payment paid (and total > 0)
    A->>DB: transition request_refund → refund_pending, event refund_requested
    A->>DB: INSERT refund 'pending' (one non-failed refund per order), send refund.process
  else payment refund_failed (Retry refund)
    A->>DB: transition retry_refund → refund_pending, event refund_requested {refundId, retry}
    A->>DB: re-open the SAME refund (failed → pending), send refund.process {same refundId}
  end
  A-->>C: 202 order detail
  Q->>Wk: refund.process {refundId}
  Wk->>DB: short transaction: lock refund, if not pending → skip, attempts + 1
  Wk->>R: refund(refundId as provider idempotency reference, amount), bounded by PROVIDER_TIMEOUT_MS
  alt success
    Wk->>DB: refund succeeded, transition refund_succeeded → cancelled/refunded, queue refund_confirmation email
  else failure or timeout
    Wk->>DB: failure_reason (emails masked)
    Wk-->>Q: throw → retry with backoff
    Note over Q: retries exhausted → refund.process.dlq
    Q->>Wk: refund.process.dlq
    Wk->>DB: refund failed, transition refund_failed → payment refund_failed
  end
  opt our handler outlived the DLQ (job expiry, reconciler duplicate) and its provider call succeeds (late success)
    Wk->>DB: refund failed → succeeded, transition refund_succeeded (from refund_failed) → cancelled/refunded, one email
  end
  Note over Q,Wk: Reconciler (every 5 min): a refund still pending with no activity for 10 min gets refund.process again
```

A retry never creates a second refund: the provider sees the same refund id, so if the first call actually paid out
(a timeout, or a DB outage after the provider succeeded), it dedupes instead of refunding twice. A provider call is
cut off after `PROVIDER_TIMEOUT_MS` (default 20s), well below the 60s job expiry, so a hung call fails and retries
instead of outliving its job. A timed-out call's result is ignored; the next retry uses the same refund id, so a real
provider returns the earlier success. `complete()` also accepts a success from a handler that outlived the DLQ (the
refund is already `failed`), and the order ends `refunded`. The reconciler picks idle rows `FOR UPDATE SKIP LOCKED`
inside its transaction, so it never re-enqueues a refund whose attempt is being claimed.

## Status model

Every order has two statuses: the **order status** ("is the order alive?") and the **payment status** ("where is the
money?"). Only the transitions below can change them, each one a guarded `UPDATE … WHERE (order_status,
payment_status) IN (from-pairs) RETURNING`. The database's `order_payment_status_pair` CHECK accepts exactly these
nine pairs.

```mermaid
stateDiagram-v2
  state "pending · awaiting" as PA
  state "confirmed · paid" as CP
  state "confirmed · refund_pending" as CRP
  state "confirmed · refund_failed" as CRF
  state "cancelled · expired" as XE
  state "cancelled · cancelled" as XC
  state "cancelled · refund_pending" as XRP
  state "cancelled · refund_failed" as XRF
  state "cancelled · refunded" as XR

  [*] --> PA: create order
  [*] --> CP: create order with total 0
  PA --> PA: declined attempt (no transition)
  PA --> CP: pay (before expiry)
  PA --> XE: expire (at or after expiry)
  PA --> XC: cancel (before expiry)
  CP --> CRP: request_refund
  CRF --> CRP: retry_refund (same refund)
  CRF --> XR: refund_succeeded (late success)
  CRP --> XR: refund_succeeded
  CRP --> CRF: refund_failed
  XE --> XRP: late_payment_refund
  XC --> XRP: late_payment_refund
  XRF --> XRP: retry_refund (same refund)
  XRF --> XR: refund_succeeded (late success)
  XRP --> XR: refund_succeeded
  XRP --> XRF: refund_failed
  XR --> [*]
```

| Order · payment | Meaning | `allowedActions` |
|---|---|---|
| pending · awaiting | Unpaid, maybe with declined attempts | `approve_payment`, `decline_payment` and `cancel`, all three only while `now < expiresAt` (none once it has passed, even before the expiry job runs) |
| confirmed · paid | Paid | `request_refund` (not for a £0 order: nothing was paid) |
| confirmed · refund_pending | Refund in progress | — |
| confirmed · refund_failed / cancelled · refund_failed | Refund failed after all retries; the money is still held | `retry_refund` |
| cancelled · expired / cancelled · cancelled | Expired, or cancelled by the customer | `reorder` |
| cancelled · refund_pending | Refund in progress (including an automatic late-payment refund) | — |
| cancelled · refunded | Fully refunded | — |

`resend_notification` is added for any status pair while a notification is `failed`. Notifications, refunds and payment
attempts are separate records with their own statuses, and none of them can change the order or payment status
except through a transition.

## Implemented, simulated, or needed for production

| Implemented | Simulated | Needed for production |
|---|---|---|
| React web app (responsive) | Payment provider: synchronous, outcome chosen in the UI | Identity provider / JWT; drop the email-only session |
| Fastify API, stateless, scales horizontally | Refund provider with a configurable failure rate | Real payment/refund providers, signed webhooks, provider-side cancellation of timed-out calls |
| Worker (2 replicas locally), pg-boss delayed jobs, retries, DLQs, cron | Email failures (mailer decorator, configurable rate) | SES; alerting on DLQ growth plus automated re-drive |
| PostgreSQL with constraints, transactions, the queue | Auth: email → session token | Managed Postgres (Multi-AZ, backups, PITR), RDS Proxy |
| Real SMTP delivery to Mailpit | Dev panel (expire now, late approval, failure rates) | Secrets Manager, least-privilege DB roles, encryption at rest |
| Idempotency keys, rate limiting (in memory, per instance), helmet, CORS, health checks, graceful shutdown | | WAF, TLS, `trustProxy` behind the load balancer; shared rate-limit store or edge limits |
| Structured logs with request ids and PII redaction | | OpenTelemetry metrics (queue depth, DLQ size, expiry lag), CI/CD, slim images |

## Key technical decisions

| Decision | Why | Rejected alternatives |
|---|---|---|
| **PostgreSQL as the job queue (pg-boss)** | A job is inserted in the **same transaction** as the status change it belongs to, which gives outbox semantics for free. It brings delayed jobs, retries, DLQs, singleton keys and cron, is safe with several workers, and needs one infrastructure component | Redis + BullMQ: the DB and queue can't commit together, so it would need an outbox + relay anyway. Hand-rolled `SKIP LOCKED` polling: re-implements retries, backoff and DLQs |
| **Separate api and worker processes** from one codebase | Different workloads scale independently; background work never runs inside a request (brief §5) | Running jobs inside the API process |
| **Modular monolith, feature-first, functions over classes** | Small files, explicit `(deps, input)` use cases, no DI container. Easy to read and test | Microservices (no requirement drives them); NestJS-style service classes |
| **Fastify 5 + Zod** (`fastify-type-provider-zod`) | Small, schema validation and pino logging built in, graceful `close()`. Zod schemas are shared with the web app through `contracts` | Express (more glue code); NestJS (heavier than needed) |
| **Kysely** (typed SQL builder) | Guarded `UPDATE … WHERE … RETURNING`, conditional stock decrements and DB `now()` stay visible in the code. pg-boss's `fromKysely` enqueues inside the transaction | Prisma (hides the SQL, mid-rewrite); Drizzle (pre-1.0) |
| **Two statuses per order + separate payment attempts, refunds and notifications** | Matches Stripe, Shopify, Medusa and Saleor. The brief asks for both an order and a payment status. A declined attempt doesn't need a "failed" status | One merged status (caught in requirements review); `payment = failed` on decline |
| **All status changes in `order-transitions.ts`** | One guarded compare-and-set path that also writes the event and counters. The DB CHECK on status pairs is a second line of defence | Status updates scattered across use cases |
| **Integer minor units, rates in basis points, half-up rounding per line** | No floating-point money; VAT on the discounted net (HMRC VAT Notice 700) | Floats; order-level VAT rounding |
| **Reserve stock and coupon at order creation** | Payment can't fail for lack of stock; matches Medusa and Saleor. Released on expiry or cancellation | Reserving at payment time (two customers could pay for the last unit) |
| **Server-side `allowedActions`** | The UI never decides what's allowed, so business rules live in one place | Duplicated rules in React |
| **Database time (`now()`) for expiry** | Instance clock skew can't break the payment-vs-expiry race | `Date.now()` in application code |
| **Mantine + TanStack Query** on the frontend | Responsive Badge, Timeline, Table and AppShell with no design work; polling that stops when nothing is pending | Hand-written CSS components; manual polling |

## Reliability

| Concern | How it's handled |
|---|---|
| Atomic transitions | Each use case runs in one transaction (`withTransaction`, retried up to 3 times on deadlock `40P01` or serialization failure `40001`). The status change, events, counters and job enqueue commit together |
| Concurrent actions | Guarded transitions (0 rows means a typed conflict, never an overwrite); atomic stock decrement in ascending product id order; partial unique indexes on coupon redemptions and active refunds; unique `(order_id, type)` on notifications; `FOR UPDATE` on the order while recording a payment |
| No lost work | Jobs are rows in Postgres, enqueued in the same transaction, delivered at least once, and survive restarts. They are not lost if a worker dies mid-job |
| Idempotent handlers | Each handler re-reads the row and exits if the work is done: expire on a non-awaiting order, send on a `sent` notification, process on a non-pending refund. DLQ handlers are guarded too |
| Failures stay visible | After retries run out, the notification is `failed` or the payment is `refund_failed`, with an order event, and the customer gets **Resend email** / **Retry refund**. An email failure never changes the order or payment status |
| Safety nets | The expiry sweeper runs every minute; each order expires in its own transaction, so one bad order can't stall the rest. The reconciler runs every 5 minutes and re-enqueues refunds left `pending` and notifications left `queued` with no activity for 10 minutes (lost job, or a DLQ handler that never finished). A daily job purges idempotency keys and expired sessions |
| Network I/O | Provider and SMTP calls happen outside DB transactions. Payment and refund provider calls time out after `PROVIDER_TIMEOUT_MS` (20s, below the 60s job expiry). `statement_timeout` is 5s; SMTP connection, greeting and socket timeouts are 15s; email and refund jobs expire after 60s. Dead-letter handlers retry up to 10 times with backoff, so a short DB outage can't leave a refund `pending` or a notification `queued` |
| Client retries | Idempotency keys on every mutating order endpoint. A replay returns the stored 2xx response; the same key with a different body returns `422 IDEMPOTENCY_KEY_REUSED`, also when both requests arrive together (`POST /orders` stores the request hash on the order). The web app keeps one key per user intent. After a network error on payment it shows "Checking payment status…" and refetches |
| Shutdown and health | SIGTERM makes `/readyz` return 503, then the API drains via `app.close()`. Workers stop with `boss.stop({ graceful: true, timeout: 30s })`; compose allows 35s |
| Configuration | Env is validated with Zod at startup; invalid config stops the process |
| Observability | pino JSON logs; the request id travels in job payloads and handler logs; emails and the `Authorization` header are redacted |

**Known edges.** These are accepted for now and listed in the README with the reasons:
- Two concurrent approvals of one order with *different* keys can drop the second.
- Concurrent same-key cancel, refund or resend requests can return `409 INVALID_TRANSITION` instead of a replay.
- Concurrent deliveries of the same payment can call the provider twice. Only one attempt is recorded, and both calls
  pass the customer's idempotency key to `authorise`, so a real provider charges once.
- If recording a refund success fails after the provider succeeded, the next attempt calls the provider again with the
  same refund id as its idempotency reference. This also covers **Retry refund** after `refund_failed`: it re-opens the
  same refund rather than creating a new one, so a refund that was actually paid out (timeout, DB outage) is not paid
  twice. A real provider must honour that reference; the simulated one ignores it.
- A timed-out provider call is abandoned, not cancelled: it may still complete at the provider, and nothing observes
  that result. For a refund, the next retry (job retry, or **Retry refund** after `refund_failed`) uses the same refund
  id, so a real provider returns the earlier success. `complete()` separately accepts a success from a handler that
  outlived the DLQ (`refund_failed → refunded`). For a payment, a timed-out authorisation that actually succeeded at
  the provider is only picked up if the customer retries with the same key, or (in production) a webhook arrives.

## Security

| Concern | How it's handled |
|---|---|
| Authentication | Out of scope (brief §6). As a stand-in, `POST /session` exchanges a known email for a random 32-byte bearer token, and only its hash is stored; sessions expire after 24h. The `request-context` plugin is the only place to swap in IdP/JWT; use cases don't change |
| Authorisation | Every order query is scoped to the session customer. Another customer's order returns `404`, not `403`. Idempotency keys are scoped per customer + route. `POST /orders` with any email other than the session customer's returns `403 EMAIL_MISMATCH`, whether or not that email exists (the spec table's `404 CUSTOMER_NOT_FOUND` would let it be used to probe for customers) |
| Money integrity | The client sends product ids, quantities, a coupon code and the total it saw, never prices. The server re-prices everything, and a different total returns `409 QUOTE_CHANGED` |
| Input validation | Zod on every route (strict objects, integer bounds, UUID params); 64 KiB body limit |
| Injection | Parameterised SQL through Kysely only; every value in email templates is HTML-escaped |
| Abuse | `@fastify/rate-limit`: 100/min per IP, and 10/min on `POST /session` to slow email enumeration. Counters are in memory per API instance, so N instances allow N× the limit; production needs a shared store or edge/WAF limits |
| Headers / CORS | `@fastify/helmet`; CORS limited to `WEB_ORIGIN` |
| Dev endpoints | `/dev/*` routes are registered only when `NODE_ENV=development` **and** `DEV_TOOLS_ENABLED=true`. The web panel renders only if `GET /dev/settings` succeeds |
| Data protection | Emails and auth headers are redacted in logs; email addresses inside stored/logged/returned error text are masked (`safeErrorText`); clients see no stack traces or SQL (`500 INTERNAL`); no secrets in the repo (`.env.example` only) |
| Database as a backstop | CHECKs on amounts, `net = subtotal − discount`, `total = net + VAT`, status enums and status pairs. A trigger makes `order_events` append-only |

## Production readiness

The step-by-step list is in the [README](../README.md#production-readiness). In summary:
- real auth and signed payment webhooks
- managed Postgres and ECS services that scale separately
- secrets, least-privilege roles, WAF/TLS and `trustProxy`
- metrics and alerts on queue depth and DLQs
- CI/CD with slim images
