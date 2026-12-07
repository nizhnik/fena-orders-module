import type { ColumnType } from 'kysely';
import type { CreatedAt, PgNumeric } from './columns.js';

// HTTP idempotency records and dev-tool settings.

export interface IdempotencyKeysTable {
  scope: string;
  key: string;
  request_hash: string;
  response_status: number | null;
  response_body: ColumnType<unknown, unknown, unknown>;
  created_at: CreatedAt;
}

export interface DevSettingsTable {
  id: number;
  email_failure_rate: PgNumeric;
  refund_failure_rate: PgNumeric;
}
