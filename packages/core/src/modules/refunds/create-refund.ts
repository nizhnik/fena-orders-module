import type { Trx } from '../../db/database.js';
import type { Queue } from '../../shared/queue.js';

/**
 * Inserts the pending refund and enqueues `refund.process`. The `refund_requested` event is recorded by
 * the caller's guarded transition (`request_refund` / `late_payment_refund`), which must run first.
 */
export async function createRefundInTx(
  trx: Trx,
  queue: Queue,
  input: { orderId: string; amountMinor: number; requestId?: string },
): Promise<string> {
  const { id } = await trx.insertInto('refunds')
    .values({ order_id: input.orderId, amount_minor: input.amountMinor, status: 'pending' })
    .returning('id').executeTakeFirstOrThrow();
  await queue.send(trx, 'refund.process', { refundId: id, requestId: input.requestId });
  return id;
}
