import type { Deps } from '../../shared/deps.js';
import { withTransaction } from '../../shared/transaction.js';
import {
  lockIdlePendingRefundIds, lockIdleQueuedNotificationIds, touchNotifications, touchRefunds,
} from './reconciler.repository.js';

/** Longer than a job's whole retry schedule (5 retries, backoff capped at 300s), so live work is left alone. */
export const RECONCILE_IDLE_MINUTES = 10;
const BATCH_SIZE = 100;

/**
 * Reconciler (cron `maintenance.reconcile`, every 5 minutes): re-enqueues `refund.process` for refunds
 * and `notification.send` for notifications that stayed `pending` / `queued` with no activity for
 * `RECONCILE_IDLE_MINUTES` — a lost job, or a DLQ handler that never finished. Duplicates are harmless:
 * the refund claim and the notification claim are guarded, the refund id is the provider's idempotency
 * reference, and `notification.send` dedupes a queued job per notification (singletonKey).
 */
export async function reconcileStuckWork(
  deps: Deps,
  input: { idleMinutes?: number } = {},
): Promise<{ refunds: number; notifications: number }> {
  const minutes = input.idleMinutes ?? RECONCILE_IDLE_MINUTES;
  // One transaction: rows are picked under FOR UPDATE SKIP LOCKED, so a claim in progress is never
  // re-enqueued, and the jobs commit together with the `updated_at` touch.
  const { refundIds, notificationIds } = await withTransaction(deps.db, async (trx) => {
    const refundIds = await lockIdlePendingRefundIds(trx, minutes, BATCH_SIZE);
    const notificationIds = await lockIdleQueuedNotificationIds(trx, minutes, BATCH_SIZE);
    for (const refundId of refundIds) await deps.queue.send(trx, 'refund.process', { refundId });
    for (const notificationId of notificationIds) await deps.queue.send(trx, 'notification.send', { notificationId });
    await touchRefunds(trx, refundIds);
    await touchNotifications(trx, notificationIds);
    return { refundIds, notificationIds };
  });
  return { refunds: refundIds.length, notifications: notificationIds.length };
}
