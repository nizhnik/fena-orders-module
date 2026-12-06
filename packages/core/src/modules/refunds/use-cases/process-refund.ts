import type { Deps } from '../../../shared/deps.js';
import { withTransaction } from '../../../shared/transaction.js';
import { enqueueNotification } from '../../notifications/use-cases/enqueue-notification.js';
import { applyTransition } from '../../orders/order-transitions.js';

const MAX_ERROR_LENGTH = 500;

/** Claims an attempt in a short transaction; null unless the refund is pending. */
async function claimAttempt(deps: Deps, refundId: string) {
  return withTransaction(deps.db, async (trx) => {
    const refund = await trx.selectFrom('refunds').selectAll().where('id', '=', refundId).forUpdate().executeTakeFirst();
    if (!refund) throw new Error(`Refund ${refundId} not found`);
    if (refund.status !== 'pending') return null;
    await trx.updateTable('refunds').set((eb) => ({ attempts: eb('attempts', '+', 1) })).where('id', '=', refund.id).execute();
    const order = await trx.selectFrom('orders').select('currency').where('id', '=', refund.order_id).executeTakeFirstOrThrow();
    return { ...refund, currency: order.currency };
  });
}

async function complete(deps: Deps, refund: { id: string; order_id: string }, providerReference: string) {
  await withTransaction(deps.db, async (trx) => {
    const done = await trx.updateTable('refunds')
      .set({ status: 'succeeded', completed_at: deps.clock.now(), provider_reference: providerReference, failure_reason: null })
      .where('id', '=', refund.id).where('status', '=', 'pending').returning('id').executeTakeFirst();
    if (!done) return;
    const moved = await applyTransition(trx, {
      orderId: refund.order_id,
      transition: 'refund_succeeded',
      event: { type: 'refund_succeeded', data: { refundId: refund.id } },
    });
    if (!moved) throw new Error(`Refund ${refund.id} succeeded but order ${refund.order_id} is not refund_pending`);
    await enqueueNotification(trx, deps.queue, { orderId: refund.order_id, type: 'refund_confirmation' });
  });
}

export async function processRefund(deps: Deps, input: { refundId: string }): Promise<'succeeded' | 'skipped'> {
  const refund = await claimAttempt(deps, input.refundId);
  if (!refund) return 'skipped';
  let providerReference: string;
  try {
    // No DB transaction is open here: never hold one across provider I/O.
    ({ providerReference } = await deps.refundProvider.refund({
      refundId: refund.id, amountMinor: refund.amount_minor, currency: refund.currency,
    }));
  } catch (error) {
    const message = (error instanceof Error ? error.message : String(error)).slice(0, MAX_ERROR_LENGTH);
    await deps.db.updateTable('refunds').set({ failure_reason: message }).where('id', '=', refund.id).execute();
    throw error;
  }
  await complete(deps, refund, providerReference);
  return 'succeeded';
}
