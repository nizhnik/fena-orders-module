import type { ColumnType, Generated } from 'kysely';
import type { NotificationStatus, NotificationType, RefundStatus } from '@fena/contracts';
import type { CreatedAt, Ts } from './columns.js';

// Refunds, notifications and the order event timeline.

export interface RefundsTable {
  id: Generated<string>;
  order_id: string;
  amount_minor: number;
  status: RefundStatus;
  attempts: Generated<number>;
  failure_reason: string | null;
  provider_reference: string | null;
  requested_at: CreatedAt;
  completed_at: Ts | null;
  updated_at: Ts;
}

export interface NotificationsTable {
  id: Generated<string>;
  order_id: string;
  type: NotificationType;
  status: NotificationStatus;
  attempts: Generated<number>;
  last_error: string | null;
  sent_at: Ts | null;
  created_at: CreatedAt;
  updated_at: Ts;
}

export interface OrderEventsTable {
  id: Generated<string>;
  order_id: string;
  type: string;
  data: ColumnType<unknown, unknown, never>;
  created_at: CreatedAt;
}
