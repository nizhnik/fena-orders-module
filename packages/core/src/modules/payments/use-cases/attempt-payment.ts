import type { OrderDetailDto, PaymentOutcome } from '@fena/contracts';
import type { OrderRow } from '../../../db/types.js';
import type { Deps } from '../../../shared/deps.js';
import { DomainError } from '../../../shared/errors.js';
import { withTimeout } from '../../../shared/with-timeout.js';
import { getOrderRowWithExpiry, loadOrderDetail } from '../../orders/orders.repository.js';
import { hasAttemptWithKey } from '../payment-attempts.repository.js';
import { recordPaymentOutcome } from './record-payment-outcome.js';

/**
 * A customer may start a payment only while the order is pending/awaiting and before `expires_at`
 * by DB `now()` (the browser countdown can lag). An approval that reaches the provider and is then
 * overtaken by expiry/cancellation is still recorded by `recordPaymentOutcome` (late path + auto-refund).
 */
function assertPayable(order: OrderRow & { past_expiry: boolean }): void {
  const awaiting = order.order_status === 'pending' && order.payment_status === 'awaiting';
  if (awaiting && !order.past_expiry) return;
  throw new DomainError('INVALID_TRANSITION', 'Order can no longer be paid', {
    orderId: order.id, paymentStatus: order.payment_status, expired: awaiting && order.past_expiry,
  });
}

/** Customer-initiated simulated payment: provider call outside any transaction, then one recording path. */
export async function attemptPayment(
  deps: Deps,
  input: { customerId: string; orderId: string; outcome: PaymentOutcome; idempotencyKey: string; requestId?: string },
): Promise<OrderDetailDto> {
  const order = await getOrderRowWithExpiry(deps.db, input.orderId, input.customerId);
  if (!order) throw new DomainError('ORDER_NOT_FOUND', 'Order not found', { orderId: input.orderId });
  const detail = () =>
    loadOrderDetail(deps.db, { orderId: order.id, customerId: input.customerId, now: deps.clock.now() });
  if (await hasAttemptWithKey(deps.db, order.id, input.idempotencyKey)) return detail(); // replay: no second charge
  assertPayable(order);
  const result = await withTimeout(deps.paymentProvider.authorise({
    orderId: order.id, amountMinor: order.total_minor, currency: order.currency, outcome: input.outcome,
    idempotencyKey: input.idempotencyKey,
  }), deps.config.providerTimeoutMs, 'Payment provider');
  await recordPaymentOutcome(deps, {
    orderId: order.id, outcome: result.outcome, providerReference: result.providerReference,
    declineReason: result.declineReason, idempotencyKey: input.idempotencyKey, requestId: input.requestId,
  });
  return detail();
}
