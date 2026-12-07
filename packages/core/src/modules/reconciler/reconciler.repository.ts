import { sql } from 'kysely';
import type { Db, Trx } from '../../db/database.js';

const idleFor = (minutes: number) => sql<boolean>`updated_at < now() - make_interval(mins => ${minutes})`;

/** Refunds still `pending` with no activity for `minutes` (DB `now()`), oldest first. */
export async function findIdlePendingRefundIds(db: Db, minutes: number, limit: number): Promise<string[]> {
  const rows = await db.selectFrom('refunds').select('id')
    .where('status', '=', 'pending').where(idleFor(minutes))
    .orderBy('updated_at').limit(limit).execute();
  return rows.map((r) => r.id);
}

/** Notifications still `queued` with no activity for `minutes` (DB `now()`), oldest first. */
export async function findIdleQueuedNotificationIds(db: Db, minutes: number, limit: number): Promise<string[]> {
  const rows = await db.selectFrom('notifications').select('id')
    .where('status', '=', 'queued').where(idleFor(minutes))
    .orderBy('updated_at').limit(limit).execute();
  return rows.map((r) => r.id);
}

/** Marks re-enqueued rows as active again, so the next run does not enqueue them a second time. */
export async function touchRefunds(trx: Trx, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await trx.updateTable('refunds').set({ updated_at: sql`now()` })
    .where('id', 'in', ids).where('status', '=', 'pending').execute();
}

export async function touchNotifications(trx: Trx, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await trx.updateTable('notifications').set({ updated_at: sql`now()` })
    .where('id', 'in', ids).where('status', '=', 'queued').execute();
}
