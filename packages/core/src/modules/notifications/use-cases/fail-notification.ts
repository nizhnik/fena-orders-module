import type { Deps } from '../../../shared/deps.js';
import { safeErrorText } from '../../../shared/safe-error-text.js';
import { withTransaction } from '../../../shared/transaction.js';
import { recordOrderEvent } from '../../events/record-order-event.js';

/**
 * DLQ handler: retries are exhausted. Never touches order or payment status. Only a `queued` row
 * fails, so a DLQ redelivery records no second `notification_failed` event.
 */
export async function failNotification(deps: Deps, input: { notificationId: string; error: string }): Promise<void> {
  await withTransaction(deps.db, async (trx) => {
    const n = await trx.updateTable('notifications')
      .set({ status: 'failed', last_error: safeErrorText(input.error) })
      .where('id', '=', input.notificationId).where('status', '=', 'queued')
      .returning(['id', 'order_id', 'type']).executeTakeFirst();
    if (!n) return;
    await recordOrderEvent(trx, n.order_id, 'notification_failed', { notificationId: n.id, type: n.type });
  });
}
