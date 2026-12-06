import type { Db, Trx } from '../../db/database.js';

/** True when an outcome with this idempotency key was already recorded for the order (a replay). */
export async function hasAttemptWithKey(db: Db | Trx, orderId: string, idempotencyKey: string): Promise<boolean> {
  const row = await db.selectFrom('payment_attempts').select('id')
    .where('order_id', '=', orderId).where('idempotency_key', '=', idempotencyKey).executeTakeFirst();
  return row !== undefined;
}
