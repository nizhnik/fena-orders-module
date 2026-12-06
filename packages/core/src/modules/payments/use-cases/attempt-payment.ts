import type { OrderDetailDto, PaymentOutcome } from '@fena/contracts';
import type { Deps } from '../../../shared/deps.js';
import { DomainError } from '../../../shared/errors.js';
import { getOrderRow, loadOrderDetail } from '../../orders/orders.repository.js';
import { recordPaymentOutcome } from './record-payment-outcome.js';

/** Customer-initiated simulated payment: provider call outside any transaction, then one recording path. */
export async function attemptPayment(
  deps: Deps,
  input: { customerId: string; orderId: string; outcome: PaymentOutcome; idempotencyKey: string },
): Promise<OrderDetailDto> {
  const order = await getOrderRow(deps.db, input.orderId, input.customerId);
  if (!order) throw new DomainError('ORDER_NOT_FOUND', 'Order not found', { orderId: input.orderId });
  const result = await deps.paymentProvider.authorise({
    orderId: order.id, amountMinor: order.total_minor, currency: order.currency, outcome: input.outcome,
  });
  await recordPaymentOutcome(deps, {
    orderId: order.id, outcome: result.outcome, providerReference: result.providerReference,
    declineReason: result.declineReason, idempotencyKey: input.idempotencyKey,
  });
  return loadOrderDetail(deps.db, { orderId: order.id, customerId: input.customerId, now: deps.clock.now() });
}
