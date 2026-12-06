import { failNotification, type Deps, type JobPayloads } from '@fena/core';

export async function handleNotificationDlq(
  deps: Deps, data: JobPayloads['notification.send.dlq'], error: string,
): Promise<void> {
  await failNotification(deps, { notificationId: data.notificationId, error });
  deps.logger.error({ notificationId: data.notificationId, requestId: data.requestId, error }, 'notification retries exhausted');
}
