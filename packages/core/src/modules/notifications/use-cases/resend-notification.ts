import type { OrderDetailDto } from '@fena/contracts';
import type { Deps } from '../../../shared/deps.js';
import { DomainError } from '../../../shared/errors.js';
import { withTransaction } from '../../../shared/transaction.js';
import { recordOrderEvent } from '../../events/record-order-event.js';
import { getOrderRow, loadOrderDetail } from '../../orders/orders.repository.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function resendNotification(
  deps: Deps,
  input: { customerId: string; orderId: string; notificationId: string; requestId?: string },
): Promise<OrderDetailDto> {
  await withTransaction(deps.db, async (trx) => {
    const order = await getOrderRow(trx, input.orderId, input.customerId);
    if (!order) throw new DomainError('ORDER_NOT_FOUND', 'Order not found', { orderId: input.orderId });
    const exists = UUID_RE.test(input.notificationId) && (await trx.selectFrom('notifications').select('id')
      .where('id', '=', input.notificationId).where('order_id', '=', order.id).executeTakeFirst());
    if (!exists) throw new DomainError('NOTIFICATION_NOT_FOUND', 'Notification not found', { notificationId: input.notificationId });
    const n = await trx.updateTable('notifications').set({ status: 'queued' })
      .where('id', '=', input.notificationId).where('status', '=', 'failed')
      .returning(['id', 'type']).executeTakeFirst();
    if (!n) throw new DomainError('INVALID_TRANSITION', 'Only a failed notification can be resent', { notificationId: input.notificationId });
    await recordOrderEvent(trx, order.id, 'notification_resent', { notificationId: n.id, type: n.type });
    await deps.queue.send(trx, 'notification.send', { notificationId: n.id, requestId: input.requestId });
  });
  return loadOrderDetail(deps.db, { orderId: input.orderId, customerId: input.customerId, now: deps.clock.now() });
}
