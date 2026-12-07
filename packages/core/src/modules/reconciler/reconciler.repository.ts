import { sql } from 'kysely';
import type { Trx } from '../../db/database.js';

const idleFor = (minutes: number) => sql<boolean>`updated_at < now() - make_interval(mins => ${minutes})`;

/**
 * Locks refunds still `pending` with no activity for `minutes` (DB `now()`), oldest first. SKIP LOCKED
 * leaves out a row whose attempt is being claimed right now; the idle check is read under the lock, so a
 * claim that committed in the meantime (it bumps `updated_at`) is left out too.
 */
export async function lockIdlePendingRefundIds(trx: Trx, minutes: number, limit: number): Promise<string[]> {
  const rows = await trx.selectFrom('refunds').select('id')
    .where('status', '=', 'pending').where(idleFor(minutes))
    .orderBy('updated_at').limit(limit).forUpdate().skipLocked().execute();
  return rows.map((r) => r.id);
}

/** Same as `lockIdlePendingRefundIds`, for notifications still `queued`. */
export async function lockIdleQueuedNotificationIds(trx: Trx, minutes: number, limit: number): Promise<string[]> {
  const rows = await trx.selectFrom('notifications').select('id')
    .where('status', '=', 'queued').where(idleFor(minutes))
    .orderBy('updated_at').limit(limit).forUpdate().skipLocked().execute();
  return rows.map((r) => r.id);
}

/** Marks re-enqueued (locked) rows as active again, so the next run does not enqueue them a second time. */
export async function touchRefunds(trx: Trx, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await trx.updateTable('refunds').set({ updated_at: sql`now()` }).where('id', 'in', ids).execute();
}

export async function touchNotifications(trx: Trx, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await trx.updateTable('notifications').set({ updated_at: sql`now()` }).where('id', 'in', ids).execute();
}
