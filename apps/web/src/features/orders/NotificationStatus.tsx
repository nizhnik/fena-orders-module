import type { NotificationDto } from '@fena/contracts';
import { Group, Stack, Text } from '@mantine/core';
import { StatusBadge } from '../../components/StatusBadge';
import { notificationTypeLabels } from '../../lib/event-presentation';
import { formatDateTime } from '../../lib/format-date';

export function notificationDetail(notification: NotificationDto): string {
  const { status, attempts, sentAt } = notification;
  if (status === 'sent') return sentAt ? `Sent ${formatDateTime(sentAt)}` : 'Sent';
  if (status === 'failed') return `Failed after ${attempts} ${attempts === 1 ? 'attempt' : 'attempts'}`;
  return attempts > 0 ? `Retrying (attempt ${attempts})` : 'Waiting to send';
}

export function NotificationStatus({ notifications }: { notifications: NotificationDto[] }) {
  if (notifications.length === 0) return <Text c="dimmed" size="sm">No emails yet.</Text>;
  return (
    <Stack gap="xs">
      {notifications.map((notification) => (
        <Group key={notification.id} justify="space-between" wrap="nowrap">
          <Stack gap={0}>
            <Text size="sm">{notificationTypeLabels[notification.type]}</Text>
            <Text size="xs" c="dimmed">{notificationDetail(notification)}</Text>
          </Stack>
          <StatusBadge kind="notification" status={notification.status} />
        </Group>
      ))}
    </Stack>
  );
}
