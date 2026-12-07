import { sql, type Kysely } from 'kysely';

/**
 * `updated_at` = last activity on a refund / notification (created, re-opened/resent, or an attempt
 * claimed). The reconciler re-enqueues rows that stayed `pending` / `queued` with no activity for a
 * while (their job was lost or its DLQ handler never finished).
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql.raw(`
ALTER TABLE refunds ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE notifications ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX refunds_pending_updated_idx ON refunds (updated_at) WHERE status = 'pending';
CREATE INDEX notifications_queued_updated_idx ON notifications (updated_at) WHERE status = 'queued';`).execute(db);
}
