import type { OrderDetailDto } from '@fena/contracts';
import type { Trx } from '../../../db/database.js';
import type { OrderRow } from '../../../db/types.js';
import type { Deps } from '../../../shared/deps.js';
import { DomainError } from '../../../shared/errors.js';
import { withTransaction } from '../../../shared/transaction.js';
import { isRefundable } from '../../orders/domain/refundable.js';
import { applyTransition } from '../../orders/order-transitions.js';
import { getOrderRow, loadOrderDetail } from '../../orders/orders.repository.js';
import { createRefundInTx } from '../create-refund.js';
import { findFailedRefundForUpdate, reopenRefundInTx } from '../reopen-refund.js';

const invalid = (orderId: string) =>
  new DomainError('INVALID_TRANSITION', 'Order cannot be refunded in its current state', { orderId });

/** First refund of a paid order: a new refund row. */
async function requestInTx(trx: Trx, deps: Deps, order: OrderRow, requestId?: string): Promise<void> {
  if (!isRefundable({ paymentStatus: order.payment_status, totalMinor: order.total_minor })) throw invalid(order.id);
  const moved = await applyTransition(trx, {
    orderId: order.id,
    transition: 'request_refund',
    event: { type: 'refund_requested', data: { amountMinor: order.total_minor } },
  });
  if (!moved) throw invalid(order.id);
  await createRefundInTx(trx, deps.queue, { orderId: order.id, amountMinor: order.total_minor, requestId });
}

/** Retry after `refund_failed`: re-opens the same refund, never a new one (no second provider payout). */
async function retryInTx(trx: Trx, deps: Deps, order: OrderRow, requestId?: string): Promise<void> {
  const refund = await findFailedRefundForUpdate(trx, order.id);
  if (!refund) throw invalid(order.id);
  const moved = await applyTransition(trx, {
    orderId: order.id,
    transition: 'retry_refund',
    event: { type: 'refund_requested', data: { amountMinor: refund.amount_minor, refundId: refund.id, retry: true } },
  });
  if (!moved) throw invalid(order.id);
  await reopenRefundInTx(trx, deps.queue, { refundId: refund.id, requestId });
}

/** Serves both `request_refund` and `retry_refund` (same endpoint); the order's payment status picks one. */
export async function requestRefund(
  deps: Deps,
  input: { customerId: string; orderId: string; requestId?: string },
): Promise<OrderDetailDto> {
  await withTransaction(deps.db, async (trx) => {
    const order = await getOrderRow(trx, input.orderId, input.customerId);
    if (!order) throw new DomainError('ORDER_NOT_FOUND', 'Order not found', { orderId: input.orderId });
    if (order.payment_status === 'refund_failed') return retryInTx(trx, deps, order, input.requestId);
    return requestInTx(trx, deps, order, input.requestId);
  });
  return loadOrderDetail(deps.db, { orderId: input.orderId, customerId: input.customerId, now: deps.clock.now() });
}
