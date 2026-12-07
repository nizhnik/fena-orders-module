import { sql } from 'kysely';
import type { Trx } from '../../db/database.js';
import type { RefundRow } from '../../db/types.js';
import type { Queue } from '../../shared/queue.js';

/** The order's most recent failed refund, locked; the one a retry re-opens. */
export async function findFailedRefundForUpdate(trx: Trx, orderId: string): Promise<RefundRow | null> {
  const row = await trx.selectFrom('refunds').selectAll()
    .where('order_id', '=', orderId).where('status', '=', 'failed')
    .orderBy('requested_at', 'desc').limit(1).forUpdate().executeTakeFirst();
  return row ?? null;
}

/**
 * Re-opens a failed refund (`failed → pending`) and enqueues `refund.process` for the same id, so the
 * provider receives the same idempotency reference and cannot pay out twice. `attempts` keeps counting.
 * The `refund_requested` event is recorded by the caller's guarded `retry_refund` transition.
 */
export async function reopenRefundInTx(
  trx: Trx,
  queue: Queue,
  input: { refundId: string; requestId?: string },
): Promise<void> {
  const reopened = await trx.updateTable('refunds')
    .set({ status: 'pending', failure_reason: null, updated_at: sql`now()` })
    .where('id', '=', input.refundId).where('status', '=', 'failed')
    .returning('id').executeTakeFirst();
  if (!reopened) throw new Error(`Refund ${input.refundId} is no longer failed`);
  await queue.send(trx, 'refund.process', { refundId: input.refundId, requestId: input.requestId });
}
