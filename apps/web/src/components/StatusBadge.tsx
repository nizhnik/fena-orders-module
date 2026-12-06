import type { NotificationStatus, OrderStatus, PaymentStatus, RefundStatus } from '@fena/contracts';
import { Badge } from '@mantine/core';
import { statusPresentation } from '../lib/status-presentation';

type StatusBadgeProps =
  | { kind: 'order'; status: OrderStatus }
  | { kind: 'payment'; status: PaymentStatus }
  | { kind: 'refund'; status: RefundStatus }
  | { kind: 'notification'; status: NotificationStatus };

export function StatusBadge(props: StatusBadgeProps) {
  const table: Record<string, { label: string; color: string }> = statusPresentation[props.kind];
  const { label, color } = table[props.status] ?? { label: props.status, color: 'gray' };
  return <Badge color={color} variant="light">{label}</Badge>;
}
