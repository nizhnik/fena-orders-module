# Project rules — Fena Orders module

Take-home assessment: Orders module for a UK/IE e-commerce shop. Design: `docs/superpowers/specs/2026-12-06-orders-module-design.md`.

## Vocabulary
- Use the terms in `docs/glossary.md` exactly — in code, DB, API, UI text and docs. If a concept is missing, add it to the glossary first.
- Statuses and error codes are defined once in `packages/contracts`; never redeclare string literals elsewhere.

## Money
- Integer minor units only (`…Minor`); rates in basis points (`…Bp`). No floating-point arithmetic on money.
- Rounding: half-up, per line, via `shared/money.ts` only.
- The server computes all prices; never trust amounts from the client.

## Backend structure
- Layers: route/handler → use case → domain (pure) + repository (SQL). No business logic in routes, handlers or repositories.
- Domain code is pure: no I/O, no `Date.now()`, no randomness. Time comes from `Clock` or DB `now()`.
- One use case per file: `(deps, input) => Promise<result>`; dependencies passed explicitly; no DI container, no service classes.
- Status changes happen **only** in `order-transitions.ts` via guarded `UPDATE … WHERE status = expected RETURNING`; it also records the order event and counters.
- Every use case that changes state runs in one transaction; jobs are enqueued inside that transaction.
- Job handlers must be idempotent (re-read state, exit if already done).
- Throw typed domain errors with stable codes; HTTP mapping lives only in the errors plugin.

## Frontend structure
- Feature folders under `apps/web/src/features`; shared building blocks in `components/`.
- Pages compose, components render, hooks fetch. No `fetch` in components.
- Reuse shared components (`MoneyText`, `StatusBadge`, `PriceSummary`, `OrderLinesTable`, `ErrorAlert`, …) instead of re-styling.
- Status labels/colours come only from `lib/status-presentation.ts`.
- Every page handles loading, empty and error states. Mutations send one idempotency key per user intent.
- Never decide allowed actions in the UI; render the server's `allowedActions`.

## Size & style
- Files ≲150 lines, functions ≲40 lines. Split by responsibility before they grow.
- Prefer functions and plain objects over classes.
- TypeScript strict; no `any`; validate external input with Zod.

## Security
- Every order query is scoped to the current customer.
- Parameterised SQL only (Kysely). Escape all values in email templates.
- `/dev/*` routes only when `NODE_ENV=development` and `DEV_TOOLS_ENABLED=true`.
- Never log raw emails or secrets; no secrets in the repo.

## Testing
- Domain rules: unit tests. Use cases, races, jobs: integration tests against real Postgres (Testcontainers).
- Never wait real time in tests; inject `Clock` / set `expires_at` in the past and call handlers directly.

## AI usage log
- When a conversation produces a notable decision, catch or correction, add a short excerpt to `docs/ai-usage.md`.
