import type { OrderDetailDto } from '@fena/contracts';
import type { Deps } from '../../../shared/deps.js';
import { DomainError } from '../../../shared/errors.js';
import { withTransaction } from '../../../shared/transaction.js';
import { applyTransition } from '../../orders/order-transitions.js';
import { getOrderRow, loadOrderDetail } from '../../orders/orders.repository.js';
import { createRefundInTx } from '../create-refund.js';

export async function requestRefund(
  deps: Deps,
  input: { customerId: string; orderId: string; requestId?: string },
): Promise<OrderDetailDto> {
  await withTransaction(deps.db, async (trx) => {
    const order = await getOrderRow(trx, input.orderId, input.customerId);
    if (!order) throw new DomainError('ORDER_NOT_FOUND', 'Order not found', { orderId: input.orderId });
    const moved = await applyTransition(trx, {
      orderId: order.id,
      transition: 'request_refund',
      event: { type: 'refund_requested', data: { amountMinor: order.total_minor } },
    });
    if (!moved) {
      throw new DomainError('INVALID_TRANSITION', 'Order cannot be refunded in its current state', { orderId: order.id });
    }
    await createRefundInTx(trx, deps.queue, {
      orderId: order.id, amountMinor: order.total_minor, requestId: input.requestId,
    });
  });
  return loadOrderDetail(deps.db, { orderId: input.orderId, customerId: input.customerId, now: deps.clock.now() });
}
