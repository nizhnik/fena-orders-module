import type { NotificationType } from '@fena/contracts';
import type { Trx } from '../../../db/database.js';
import type { Queue } from '../../../shared/queue.js';
import { recordOrderEvent } from '../../events/record-order-event.js';

/** Runs inside the caller's transaction: row + event + job commit (or roll back) together. */
export async function enqueueNotification(
  trx: Trx,
  queue: Queue,
  input: { orderId: string; type: NotificationType; requestId?: string },
): Promise<void> {
  const row = await trx.insertInto('notifications')
    .values({ order_id: input.orderId, type: input.type, status: 'queued' })
    .onConflict((oc) => oc.columns(['order_id', 'type']).doNothing())
    .returning('id')
    .executeTakeFirst();
  if (!row) return;
  await recordOrderEvent(trx, input.orderId, 'notification_queued', { notificationId: row.id, type: input.type });
  await queue.send(trx, 'notification.send', { notificationId: row.id, requestId: input.requestId });
}
