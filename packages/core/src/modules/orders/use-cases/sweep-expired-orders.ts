import { sql } from 'kysely';
import type { Deps } from '../../../shared/deps.js';
import { expireOrder } from './expire-order.js';

const BATCH_SIZE = 100;

/**
 * Safety net behind the per-order `order.expire` job (cron `order.sweep-expired`). Due ids are read
 * without locks; each order then expires in its own transaction (guarded, so a concurrent job,
 * sweeper or payment simply wins). One failing order is logged and skipped, never blocking the rest.
 */
export async function sweepExpiredOrders(deps: Deps): Promise<number> {
  const due = await deps.db.selectFrom('orders').select('id')
    .where('payment_status', '=', 'awaiting')
    .where(sql<boolean>`expires_at <= now()`)
    .orderBy('expires_at')
    .limit(BATCH_SIZE)
    .execute();
  let expired = 0;
  for (const { id } of due) {
    try {
      if ((await expireOrder(deps, { orderId: id })) === 'expired') expired++;
    } catch (error) {
      deps.logger.error({ err: error, orderId: id }, 'sweeper failed to expire order');
    }
  }
  return expired;
}
