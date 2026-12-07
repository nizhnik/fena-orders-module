import { reconcileStuckWork, type Deps } from '@fena/core';

/** Cron `maintenance.reconcile` (every 5 minutes): re-enqueues refunds/notifications whose job was lost. */
export async function handleReconcile(deps: Deps): Promise<void> {
  const result = await reconcileStuckWork(deps);
  if (result.refunds > 0 || result.notifications > 0) deps.logger.warn(result, 'reconciler re-enqueued stuck work');
}
