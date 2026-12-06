import type { OrderDetailDto } from '@fena/contracts';
import type { Deps } from '../../../shared/deps.js';
import { DomainError } from '../../../shared/errors.js';
import { getOrderRow, loadOrderDetail, setExpiresAtNowIfAwaiting } from '../../orders/orders.repository.js';
import { expireOrder } from '../../orders/use-cases/expire-order.js';

/** Dev panel "Expire now": not customer-scoped; runs the same expiry path as the job and sweeper. */
export async function forceExpire(deps: Deps, input: { orderId: string }): Promise<OrderDetailDto> {
  const order = await getOrderRow(deps.db, input.orderId);
  if (!order) throw new DomainError('ORDER_NOT_FOUND', 'Order not found', { orderId: input.orderId });
  await setExpiresAtNowIfAwaiting(deps.db, order.id);
  await expireOrder(deps, { orderId: order.id });
  return loadOrderDetail(deps.db, { orderId: order.id, now: deps.clock.now() });
}
