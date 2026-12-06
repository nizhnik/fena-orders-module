import { sendNotification, type Deps, type JobPayloads } from '@fena/core';

/** A throw is intentional: pg-boss retries, and the DLQ handler finalises after the last retry. */
export async function handleSendNotification(deps: Deps, data: JobPayloads['notification.send']): Promise<void> {
  const result = await sendNotification(deps, { notificationId: data.notificationId });
  deps.logger.info({ notificationId: data.notificationId, requestId: data.requestId, result }, 'notification.send handled');
}
