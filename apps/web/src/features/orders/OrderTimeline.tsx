import type { OrderEventDto } from '@fena/contracts';
import { Text, Timeline } from '@mantine/core';
import { eventLabels } from '../../lib/event-presentation';
import { formatDateTime } from '../../lib/format-date';

export function OrderTimeline({ events }: { events: OrderEventDto[] }) {
  const ordered = [...events].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return (
    <Timeline active={ordered.length - 1} bulletSize={16} lineWidth={2}>
      {ordered.map((event) => (
        <Timeline.Item key={event.id} title={eventLabels[event.type]} data-testid="timeline-event">
          <Text size="xs" c="dimmed">{formatDateTime(event.createdAt)}</Text>
        </Timeline.Item>
      ))}
    </Timeline>
  );
}
