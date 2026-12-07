# AI-assisted development

This answers brief §4 and §8.7. The whole module was built with an AI coding assistant (Claude Code) in one long
session, from reading the PDF to writing these docs. The engineer set the direction and made the product and
architecture decisions. The AI assistant analysed, researched, drafted, implemented and reviewed. Excerpts below are
quoted from that session, lightly trimmed (`…`). The engineer's messages are quoted as typed.

## Workflow

| Phase | What the AI assistant did | What the engineer did |
|---|---|---|
| **Requirements analysis** | Restated the goal and listed the gaps in the brief, each with a proposed answer | Asked for the gaps (*"what details are we missing?"*), then repeatedly asked *"does it follow their requirements?"* |
| **Research** | Ran three research tracks in parallel: UI patterns, business rules (VAT, coupons, stock, payment statuses) and architecture/stack. Cited sources | Asked for it (*"research similar apps … what architecture to use as well as stack"*) and for a comparison with real systems |
| **Design** | Wrote the design doc, `docs/glossary.md` and `CLAUDE.md`. A fresh reviewer agent ("builder check") then read the design as if it had to build from it alone | Chose Postgres + pg-boss (option A of three). Asked for the glossary and a clean, small-file architecture. Asked for a reliability and security pass. Answered the open questions: no seed data was supplied; customers *can* cancel |
| **Planning** | Wrote a 20-task TDD plan with exact interfaces between tasks, and found and fixed a task-ordering bug in it | Chose **subagent-driven** execution over the cheaper single-session option |
| **Implementation** | A controller session sent each task to a fresh implementer agent. Implementers wrote a failing test first, then the code, and committed | Not involved task by task. Every build-time ruling went into a local build ledger (kept outside the repository) with its reason and "cost if wrong", so it could be audited |
| **Review and verification** | A fresh reviewer agent checked every task against its brief and the spec. Findings went into fix rounds, which were re-reviewed. Minor findings were logged | Owns the final review; these docs list every known limitation the reviews left open |

Guardrails that kept the AI consistent across more than 50 agent runs (implementers, reviewers, researchers):
- `CLAUDE.md`, the project rules every agent reads automatically
- `docs/glossary.md`, with one name per concept
- statuses and error codes declared once in `packages/contracts`
- ESLint limits on file and function size

## Excerpts from the session

### 1. Gap analysis of the brief

The engineer asked *"yes, a is ok, what details are we missing?"*. The AI assistant answered with a list of open
questions, each with a proposed answer, e.g.:

> **Order of calculation:** apply the discount first, then VAT on the discounted amount. Calculate per line in whole
> pence/cents, round half-up, then add up the lines. …
> **Reuse:** I'd treat coupons as **single-use**. A coupon is held while the order is unpaid, released if the order
> expires, and used up once the order is paid. That needs a small addition to the data …
> **Seed data:** none was provided, so I'll write seed data that deliberately covers the tricky cases …
>
> Single-use coupons and leaving the counters alone on refund are the two that change the most. Is there anything
> here you'd decide differently?

These became the *Assumption* items in the README.

### 2. Researching VAT on discounted prices (HMRC)

The business-rules research track came back with sources:

> **Discounts:** VAT Notice 700 §7.3.2 says that for an unconditional discount the VAT is based on the discounted
> price. … Ireland: VATCA 2010 s.39 taxes the consideration actually received.
> **Rounding:** Notice 700 §17.5.1 allows VAT to be worked out per line, rounded to the nearest 1p …, but "whatever
> you decide, you must be consistent". …
> **Recommendation:** for each line, `net = unitPrice×qty − lineDiscount`, then `vat = round_half_up(net × rate)`.

This is the pricing rule in `packages/core/src/modules/orders/domain/pricing.ts`. One research recommendation was
**not** followed. The research suggested rejecting customers whose country and currency don't match. The AI
assistant argued for allowing them, because the data stores the two fields independently, and the engineer agreed.

### 3. A requirements trace caught a merged status

The engineer asked *"does it follow their requirements?"*. The AI assistant checked the draft against the PDF point
by point and found its own mistake:

> **Two separate statuses.** The PDF says *"its **payment status** must change to 'expired'"* and asks to show
> *"order **and** payment statuses"*. My last summary merged them into one, which is wrong.

The engineer replied *"ok, what about gap 1, can we adress it?"*, and the two-status model was designed next.

### 4. Comparison with Stripe, Shopify, Medusa and Saleor

The engineer said *"lgtm, but compare to real similar systems"*. The AI assistant compared four systems in a table,
noted that Fena's own status docs returned "not found" when fetched, and proposed two changes:

> 1. **Model refunds as their own record, the way Stripe does.** … This is cleaner, it's how payment companies model
>    it, and it leaves room for partial refunds later.
> 2. **Treat `failed` as retryable.** Stripe, Shopify and Medusa all keep a declined payment "awaiting" rather than
>    "failed", because "failed" sounds final. … In the data, though, the payment stays `awaiting` and the decline is
>    recorded on the payment attempt.

Both are in the final design. A declined payment stays `awaiting`, and refunds are a separate table.

### 5. The builder check found a `cancelled | paid` contradiction

Before planning, a fresh agent read only the design and the PDF and listed what it couldn't build from them:

> **1. What happens when the automatic refund for a late payment fails for good?**
> §6.8 and §6.4 say a refund that fails permanently puts the payment status back to `paid` … For a late payment, the
> order is already `cancelled`, so this produces `cancelled | paid`. That pair isn't in the §6.4 table, and §7 makes
> the database reject pairs not on that list. …
>
> **2. Is there real seed data?** … the README should say the data was missing, not that we chose to author it.

The AI assistant fixed the first point by adding a `refund_failed` payment status with **Retry refund**. It passed
the other two questions to the engineer: whether seed data existed, and whether customers could cancel unpaid
orders. The engineer answered *"didn't provide,yes"*. That reply is why the README says no data was supplied, and
why customer cancellation exists.

## Catches during the build

Each task was reviewed by an agent that hadn't written it. Some of the useful catches:

- **The sweeper ran all due orders in one transaction.** The plan specified a single-transaction batch. The
  reviewer flagged that cross-order deadlocks, or a single poison order, would roll back all 100 orders, and the
  failure would recur every minute. The ruling in the local build ledger reads: *"spec §6.6 makes the sweeper a safety net; one poison
  order or a cross-order deadlock must not stall it"*. The fix reads the due ids without locks, then expires each order in
  its own transaction and logs failures per order (`sweep-expired-orders.ts`).
- **A safety guard broke idempotent replay.** To avoid calling the payment provider for an order that can't accept
  money, a guard was added before the provider call. The re-review caught a side effect:
  > If the client retries a successful approve with the same key, for example after a timeout, the order is already
  > confirmed/paid. The retry now throws `INVALID_TRANSITION` instead of returning the order detail …

  The fix was to look up the key before the guard (commit `b74026b`). A test now pins that behaviour.
- **Idempotency keys on the order page outlived the user's intent.**
  - After a network error that had actually succeeded, the next action reused the old key.
  - "Request refund" and "Retry refund" shared one key, so a retry replayed the stale response.
  - One resend key was shared across notifications, which gave `IDEMPOTENCY_KEY_REUSED`.

  The fix derives each key from an intent signature (`useIntentKey`).
- **The confirm dialog closed before the mutation finished,** so its loading state was never visible and the button
  could be clicked again. The fix keeps it open while loading and disables the trigger.
- **The final whole-branch review corrected an earlier claim about dead-letter queues.** The DLQ rows in the queue
  table had no retry options, and they had been treated as "no retries". The reviewer checked pg-boss's defaults:
  > DLQ queues created with `{}` → pg-boss defaults retry_limit 2, retry_delay 0. A ~1s DB blip in
  > failRefund/failNotification leaves refund `pending`/order `refund_pending` forever …

  Two immediate retries were not enough to ride out a DB blip, so a refund could get stuck with no action left to
  the customer. The DLQs now retry 10 times with backoff (`queue.ts`), and the notification DLQ handler only fails a
  `queued` row, so a redelivery doesn't record a second event.
- **The provider never saw the idempotency key.** The README claimed "real providers dedupe by idempotency key",
  but `PaymentProvider.authorise` had no key parameter. The same review caught it; the key is now passed and a test
  checks it reaches the provider.
- **The e2e coupon spec could only pass once.** Coupons are single-use, so the suite needs a data reset before each
  run. A quick re-run also showed that the per-IP rate limit is shared through the web proxy. Both are listed as
  known limitations.
- **A post-build audit found a double-refund path.** A read-only audit of the finished repo traced "Retry refund":
  > A refund marked `refund_failed` may already have been paid out. "Retry refund" then refunds the money a second
  > time … Retry refund creates a refund with a new id. The provider can't recognise it as a duplicate …

  A provider call that outlived the 60s job (no timeout), or a DB outage after the provider succeeded, ends in
  `refund_failed` with the money already returned. The docs had claimed the refund-id idempotency reference covered
  retries; it only covered job retries. The fix re-opens the *same* refund on retry (same id → the provider dedupes),
  accepts a success from a handler that outlived the DLQ (`refund_failed → refunded`), and bounds provider calls with
  `PROVIDER_TIMEOUT_MS` (20s, below the job expiry). The same audit led to refusing customer approvals after expiry,
  a reconciler for stuck refunds/notifications, masking emails in error text, and closing a concurrent
  same-key/different-body gap on `POST /orders`.

## What the engineer verified and overrode

- **Decided:**
  - the architecture (Postgres + pg-boss, chosen from three options)
  - building a UI
  - the glossary and project rules
  - customer cancellation
  - subagent-driven execution
- **Challenged three times whether the design met the brief.** Each time it surfaced real gaps:
  - the merged status
  - the missing AI-usage deliverable
  - ten design gaps, including the dev panel, resend email, the coupon race and order references
- **Raised the bar on reliability and security:** *"since it involves payments etc, we need to make sure app is
  reliable and secure"*. This produced design §9 and §10.
- **Corrected a misreading:** asked *"so we need to built in ai?"*. The AI assistant confirmed that §4/§8.7 is about
  documenting this process, not adding AI features to the app.
- **Stale stack versions were not taken on trust.** The design named Node 24 and pnpm 10. The local build ledger recorded
  that only Node 22 and pnpm 12 were available and pinned `engines`/`packageManager` to match. It also checked that
  pg-boss 12 needs Node ≥ 22.12.
- **Caught UX problems that the tests missed, by trying the running app.** The developer reported *"basket visually
  blinks after changing it … it rerenders whole basket content"* and asked whether a basket could go over the stock
  level. The AI assistant traced the blink to the price summary being replaced by a skeleton on every quantity change.
  It also found that every line object was re-created on each change. The fix keeps the previous quote on screen,
  dimmed, memoises the rows and keeps unchanged lines as the same objects; a later review found every row still
  re-rendered (a shared `updating` flag), so now only the re-priced line dims and re-renders. It also caps quantities at the stock level
  and adds one-click demo-customer sign-in, each with tests.

Everything in the README and `docs/architecture.md` was checked against the code: diagrams against `QUEUES`,
routes, enums and the transition rules, and test counts against a fresh `pnpm test` run.
