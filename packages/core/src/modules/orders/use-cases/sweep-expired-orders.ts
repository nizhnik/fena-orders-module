import { sql } from 'kysely';
import type { Deps } from '../../../shared/deps.js';
import { withTransaction } from '../../../shared/transaction.js';
import { expireOrderInTx } from './expire-order.js';

const BATCH_SIZE = 100;

/**
 * Safety net behind the per-order `order.expire` job (cron `order.sweep-expired`). SKIP LOCKED lets
 * concurrent sweepers (one per worker instance) split the backlog instead of queueing on the same rows.
 */
export async function sweepExpiredOrders(deps: Deps): Promise<number> {
  return withTransaction(deps.db, async (trx) => {
    const due = await trx.selectFrom('orders').select('id')
      .where('payment_status', '=', 'awaiting')
      .where(sql<boolean>`expires_at <= now()`)
      .orderBy('expires_at')
      .limit(BATCH_SIZE)
      .forUpdate().skipLocked()
      .execute();
    let expired = 0;
    for (const { id } of due) if (await expireOrderInTx(trx, id)) expired++;
    return expired;
  });
}
