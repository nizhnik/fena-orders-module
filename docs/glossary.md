# Glossary

One name per concept, used identically in code, database, API, UI and docs.
If a concept is missing, add it here before using it in code.

## Domain terms

| Term | Code / DB name | Meaning | Do not use |
|---|---|---|---|
| Customer | `customer`, `customers` | Existing shopper record (owned by the customer module). Identified by email. | user, client, buyer |
| Product | `product`, `products` | Existing catalog item (owned by the product module). | item, SKU |
| Catalog | `catalog` | The list of products as offered to a given customer (priced in their currency). | shop list |
| Basket | `basket` | Products + quantities chosen before ordering. Lives only in the browser. | cart |
| Basket line | `basketLine` | One product × quantity in the basket. | |
| Quote | `quote` | Server-priced preview of a basket. Never persisted. | estimate, preview |
| Order | `order`, `orders` | A placed order, priced and snapshotted at creation. | purchase |
| Order reference | `reference` | Human-readable order number, e.g. `FN-000123`. Shown to customers. | order number, id (in UI) |
| Order line | `orderLine`, `order_lines` | One product × quantity within an order, with snapshotted prices. | item, row |
| Coupon | `coupon`, `customer_coupons` | A customer's discount entitlement, identified by `code`. | voucher, promo, discount code |
| Coupon redemption | `couponRedemption`, `coupon_redemptions` | Use of a coupon by an order: `reserved → redeemed \| released`. | usage |
| Discount | `discountMinor` | Amount a coupon takes off a line/order. | saving (UI may say "You save") |
| Subtotal | `subtotalMinor` | Unit price × quantity, before discount and VAT. | gross |
| Net | `netMinor` | Subtotal − discount. VAT is calculated on this. | |
| VAT | `vatMinor` | Value Added Tax amount. | tax (in code) |
| VAT rate | `vatRateBp` | VAT rate in basis points (2000 = 20%). | percentage (in code) |
| Total | `totalMinor` | Net + VAT. The amount payable. | grand total, gross |
| Minor units | suffix `Minor` | Integer pence/cents. All money fields are minor units. | cents, amount (bare) |
| Basis points | suffix `Bp` | 1/100 of a percent; used for VAT rates and coupon percentages. | |
| Currency | `currency` | `GBP` \| `EUR`; taken from customer's `orderCurrency`. | |
| Delivery country | `deliveryCountry` | `GB` \| `IE`; determines VAT rate. | country (bare), region |
| Reservation | `reserve` / `release` | Stock held by a pending order. | allocation, lock, hold |
| Backorder | `allowSellingWhenOutOfStock` | Selling with stock ≤ 0, allowed per product. | presale |
| Cancellation | `cancelOrder` | Customer cancelling an unpaid order; payment status → `cancelled`. | void, abort |
| Expiry | `expiresAt`, `expireOrder` | Moment an unpaid order stops being payable (created + 10 min). | timeout, TTL |

## Statuses (lowercase snake_case strings, defined once in `packages/contracts`)

| Status field | Values | Owned by |
|---|---|---|
| Order status `orderStatus` | `pending`, `confirmed`, `cancelled` | order |
| Payment status `paymentStatus` | `awaiting`, `paid`, `expired`, `cancelled`, `refund_pending`, `refund_failed`, `refunded` | order |
| Payment attempt outcome `outcome` | `approved`, `declined` | payment attempt |
| Refund status `status` | `pending`, `succeeded`, `failed` | refund |
| Notification status `status` | `queued`, `sent`, `failed` | notification |
| Coupon redemption status `status` | `reserved`, `redeemed`, `released` | coupon redemption |

Never call these "state". A *transition* is a change from one status to another.

## Technical terms

| Term | Meaning | Do not use |
|---|---|---|
| Payment attempt | One simulated payment try for an order. | charge, transaction |
| Payment provider / Refund provider | Interface to the (simulated) external system. | gateway, PSP (in code) |
| Refund | Record of a full refund of an order. | reversal, chargeback |
| Notification | Record of an email to send for an order (`order_confirmation`, `refund_confirmation`). | message, mail |
| Mailer | Interface that delivers a notification over SMTP. | email service |
| Order event | Append-only timeline entry for an order. | log, history, audit row |
| Transition | Guarded status change performed only by `order-transitions.ts`. | update status |
| Use case | One business operation as a function `(deps, input) => result`. | service, manager, controller |
| Repository | Module containing SQL for one table group. No business rules. | DAO, model |
| Job | Unit of background work in pg-boss. | task, message |
| Queue | Named pg-boss queue, e.g. `notification.send`. | topic, channel |
| Handler | Worker function processing one queue's jobs. | consumer, processor |
| DLQ | Dead-letter queue: jobs that exhausted retries. | failed queue |
| Sweeper | Every-minute cron job that expires overdue orders missed by their delayed job. | cron, poller |
| Reconciler | Every-5-minutes cron job (`maintenance.reconcile`) that re-enqueues refunds left `pending` and notifications left `queued` with no activity (`updated_at`) for 10 minutes. | retrier, janitor |
| Idempotency key | Client-generated key making a mutating request safe to repeat. | request id, nonce |
| Request id | Correlation id for one HTTP request, propagated into logs and jobs. | trace id (unless OpenTelemetry) |
| Session | Auth stub: token obtained by email lookup, resolving the current customer. | login |
| Dev panel | Development-only UI/endpoints to expire orders and inject failures. | admin, debug page |
| Toast | Short-lived on-screen confirmation of a user action (`showToast`). Not a Notification, which is an email record. | notification, snackbar, alert (in code) |
| Demo customer | A seeded customer offered as a one-click sign-in in dev-tools builds. | test user, guest |
| Stock limit | Most units the basket offers for an in-stock product (`maxQuantityFor`); the server re-checks at order time. | quantity cap |

## Naming conventions

- TypeScript: `camelCase` values/functions, `PascalCase` types/components, `kebab-case` file names.
- Database: `snake_case` tables (plural) and columns.
- Money: always integer with `Minor` suffix; rates with `Bp` suffix. No floats.
- Timestamps: `…At` (`createdAt`, `expiresAt`), stored as `timestamptz` UTC.
- Booleans: `is…`/`has…`/`allow…` prefixes, or past participles (`expired`, `late`).
- Error codes: `SCREAMING_SNAKE_CASE`, e.g. `COUPON_NOT_APPLICABLE`, `OUT_OF_STOCK`, `QUOTE_CHANGED`.
- Queues: `<module>.<action>`, e.g. `order.expire`, `notification.send`, DLQ `notification.send.dlq`.
