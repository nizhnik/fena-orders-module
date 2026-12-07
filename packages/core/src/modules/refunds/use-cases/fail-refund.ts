import type { Deps } from '../../../shared/deps.js';
import { safeErrorText } from '../../../shared/safe-error-text.js';
import { withTransaction } from '../../../shared/transaction.js';
import { applyTransition } from '../../orders/order-transitions.js';

/** DLQ handler: retries are exhausted. No-op unless the refund is still pending. */
export async function failRefund(deps: Deps, input: { refundId: string; error: string }): Promise<void> {
  const error = safeErrorText(input.error);
  await withTransaction(deps.db, async (trx) => {
    const refund = await trx.updateTable('refunds')
      .set({ status: 'failed', failure_reason: error })
      .where('id', '=', input.refundId).where('status', '=', 'pending')
      .returning(['id', 'order_id']).executeTakeFirst();
    if (!refund) return;
    await applyTransition(trx, {
      orderId: refund.order_id,
      transition: 'refund_failed',
      event: { type: 'refund_failed', data: { refundId: refund.id, error } },
    });
  });
}
