import type { OrderDetailDto } from '@fena/contracts';
import type { Deps } from '../../../shared/deps.js';
import { DomainError } from '../../../shared/errors.js';
import { withTransaction } from '../../../shared/transaction.js';
import { releaseCoupon } from '../../coupons/redemptions.js';
import { releaseStock } from '../../stock/reservations.js';
import { applyTransition } from '../order-transitions.js';
import { getOrderRow, loadOrderDetail } from '../orders.repository.js';

/** Customer cancellation of an unpaid order before expiry; races with payment/expiry via the guarded update. */
export async function cancelOrder(
  deps: Deps,
  input: { customerId: string; orderId: string },
): Promise<OrderDetailDto> {
  await withTransaction(deps.db, async (trx) => {
    const order = await getOrderRow(trx, input.orderId, input.customerId);
    if (!order) throw new DomainError('ORDER_NOT_FOUND', 'Order not found', { orderId: input.orderId });
    const cancelled = await applyTransition(trx, {
      orderId: order.id, transition: 'cancel', timeGuard: 'before_expiry', event: { type: 'order_cancelled' },
    });
    if (!cancelled) {
      throw new DomainError('INVALID_TRANSITION', 'Order can no longer be cancelled', { orderId: order.id });
    }
    await releaseStock(trx, order.id);
    await releaseCoupon(trx, order.id);
  });
  return loadOrderDetail(deps.db, { orderId: input.orderId, customerId: input.customerId, now: deps.clock.now() });
}
