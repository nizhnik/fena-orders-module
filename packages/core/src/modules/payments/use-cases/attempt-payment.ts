import type { OrderDetailDto, PaymentOutcome, PaymentStatus } from '@fena/contracts';
import type { Deps } from '../../../shared/deps.js';
import { DomainError } from '../../../shared/errors.js';
import { withTimeout } from '../../../shared/with-timeout.js';
import { getOrderRow, loadOrderDetail } from '../../orders/orders.repository.js';
import { hasAttemptWithKey } from '../payment-attempts.repository.js';
import { recordPaymentOutcome } from './record-payment-outcome.js';

/**
 * Statuses in which the provider may be asked at all: an approval on expired/cancelled is still
 * recorded (late path + auto-refund); anything already paid or refunding never reaches the provider.
 */
const ACCEPTS: Record<PaymentOutcome, PaymentStatus[]> = {
  approved: ['awaiting', 'expired', 'cancelled'],
  declined: ['awaiting'],
};

/** Customer-initiated simulated payment: provider call outside any transaction, then one recording path. */
export async function attemptPayment(
  deps: Deps,
  input: { customerId: string; orderId: string; outcome: PaymentOutcome; idempotencyKey: string; requestId?: string },
): Promise<OrderDetailDto> {
  const order = await getOrderRow(deps.db, input.orderId, input.customerId);
  if (!order) throw new DomainError('ORDER_NOT_FOUND', 'Order not found', { orderId: input.orderId });
  const detail = () =>
    loadOrderDetail(deps.db, { orderId: order.id, customerId: input.customerId, now: deps.clock.now() });
  if (await hasAttemptWithKey(deps.db, order.id, input.idempotencyKey)) return detail(); // replay: no second charge
  if (!ACCEPTS[input.outcome].includes(order.payment_status)) {
    throw new DomainError('INVALID_TRANSITION', 'Order cannot accept a payment in its current state', {
      orderId: order.id, paymentStatus: order.payment_status,
    });
  }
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
