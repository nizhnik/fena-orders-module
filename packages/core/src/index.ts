// Public surface of @fena/core for the api and worker apps.

// Shared kernel
export * from './shared/money.js';
export * from './shared/clock.js';
export * from './shared/errors.js';
export * from './shared/config.js';
export * from './shared/logger.js';
export * from './shared/queue-names.js';
export * from './shared/queue.js';
export * from './shared/deps.js';
export * from './shared/build-deps.js';
export * from './shared/ports.js';
export { withTransaction } from './shared/transaction.js';
export { safeErrorText } from './shared/safe-error-text.js';

// Database
export { createDb, type Db, type Trx } from './db/database.js';
export { migrateToLatest } from './db/migrate.js';
export { seed } from './db/seed/seed.js';

// Adapters
export { createSmtpMailer } from './modules/notifications/smtp-mailer.js';
export { withFailureInjection } from './modules/notifications/mailer.js';
export { createSimulatedPaymentProvider } from './modules/payments/payment-provider.js';
export { createSimulatedRefundProvider } from './modules/refunds/refund-provider.js';

// Sessions & catalog
export type { CustomerWithCoupons } from './modules/customers/customers.repository.js';
export { createSession } from './modules/sessions/create-session.js';
export { resolveSession } from './modules/sessions/resolve-session.js';
export { listCatalog } from './modules/catalog/list-catalog.js';

// Orders
export { quoteOrder } from './modules/orders/use-cases/quote-order.js';
export { createOrder, type CreateOrderInput } from './modules/orders/use-cases/create-order.js';
export { listOrders } from './modules/orders/use-cases/list-orders.js';
export { getOrder } from './modules/orders/use-cases/get-order.js';
export { cancelOrder } from './modules/orders/use-cases/cancel-order.js';
export { expireOrder } from './modules/orders/use-cases/expire-order.js';
export { sweepExpiredOrders } from './modules/orders/use-cases/sweep-expired-orders.js';

// Reconciler
export { reconcileStuckWork, RECONCILE_IDLE_MINUTES } from './modules/reconciler/reconcile-stuck-work.js';

// Payments
export { attemptPayment } from './modules/payments/use-cases/attempt-payment.js';
export { recordPaymentOutcome, type PaymentOutcomeInput } from './modules/payments/use-cases/record-payment-outcome.js';

// Refunds
export { requestRefund } from './modules/refunds/use-cases/request-refund.js';
export { processRefund } from './modules/refunds/use-cases/process-refund.js';
export { failRefund } from './modules/refunds/use-cases/fail-refund.js';

// Notifications
export { sendNotification } from './modules/notifications/use-cases/send-notification.js';
export { failNotification } from './modules/notifications/use-cases/fail-notification.js';
export { resendNotification } from './modules/notifications/use-cases/resend-notification.js';

// HTTP idempotency
export {
  findIdempotencyRecord, saveIdempotencyRecord, type IdempotencyRecord,
} from './modules/idempotency/idempotency.repository.js';

// Dev tools
export { getDevSettings, updateDevSettings, type DevSettings } from './modules/dev/dev-settings.repository.js';
export { forceExpire } from './modules/dev/use-cases/force-expire.js';
export { simulateLateApproval } from './modules/dev/use-cases/simulate-late-approval.js';
