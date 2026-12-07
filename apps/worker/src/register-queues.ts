import { ensureQueues, QUEUES, safeErrorText, type Deps, type JobPayloads, type QueueName, type QueueOverrides } from '@fena/core';
import type { JobWithMetadata, PgBoss } from 'pg-boss';
import { handleNotificationDlq } from './handlers/notification-dlq.js';
import { handleExpireOrder } from './handlers/expire-order.js';
import { handleProcessRefund } from './handlers/process-refund.js';
import { handleReconcile } from './handlers/reconcile.js';
import { handlePurgeIdempotencyKeys } from './handlers/purge-idempotency-keys.js';
import { handleRefundDlq } from './handlers/refund-dlq.js';
import { handleSendNotification } from './handlers/send-notification.js';
import { handleSweepExpiredOrders } from './handlers/sweep-expired-orders.js';

const FALLBACK_ERROR = 'retries exhausted';

/**
 * The failure of the original job is kept by pg-boss on the dead-lettered job (`sourceOutput`).
 * Masked here, so DLQ handlers never store or log a raw email address from an SMTP reply.
 */
function lastError(job: JobWithMetadata<object>): string {
  const output = job.sourceOutput ?? job.output;
  const message = (output as { message?: unknown } | null)?.message;
  return typeof message === 'string' && message ? safeErrorText(message) : FALLBACK_ERROR;
}

/** Creates/updates the queues, starts one worker per queue (batchSize 1) and registers the cron schedules. */
export async function registerQueues(boss: PgBoss, deps: Deps, overrides: QueueOverrides = {}): Promise<void> {
  await ensureQueues(boss, overrides);
  const work = <T extends object>(name: QueueName, handler: (job: JobWithMetadata<T>) => Promise<void>) =>
    boss.work<T>(name, { batchSize: 1, includeMetadata: true }, async ([job]) => {
      if (job) await handler(job as JobWithMetadata<T>);
    });

  await work<JobPayloads['order.expire']>(QUEUES.orderExpire, (job) => handleExpireOrder(deps, job.data));
  await work(QUEUES.orderSweepExpired, () => handleSweepExpiredOrders(deps));
  await work<JobPayloads['notification.send']>(QUEUES.notificationSend, (job) => handleSendNotification(deps, job.data));
  await work<JobPayloads['notification.send.dlq']>(QUEUES.notificationSendDlq, (job) =>
    handleNotificationDlq(deps, job.data, lastError(job)));
  await work<JobPayloads['refund.process']>(QUEUES.refundProcess, (job) => handleProcessRefund(deps, job.data));
  await work<JobPayloads['refund.process.dlq']>(QUEUES.refundProcessDlq, (job) =>
    handleRefundDlq(deps, job.data, lastError(job)));
  await work(QUEUES.purgeIdempotencyKeys, () => handlePurgeIdempotencyKeys(deps));
  await work(QUEUES.reconcile, () => handleReconcile(deps));

  await boss.schedule(QUEUES.orderSweepExpired, '* * * * *');
  await boss.schedule(QUEUES.purgeIdempotencyKeys, '0 3 * * *');
  await boss.schedule(QUEUES.reconcile, '*/5 * * * *');
}
