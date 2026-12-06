import type { Trx } from '../../../db/database.js';
import type { Deps } from '../../../shared/deps.js';
import { withTransaction } from '../../../shared/transaction.js';
import { releaseCoupon } from '../../coupons/redemptions.js';
import { releaseStock } from '../../stock/reservations.js';
import { applyTransition } from '../order-transitions.js';

/**
 * Guarded `expire` (only pending/awaiting with expires_at <= DB now()); stock and coupon are released
 * only when this call moved the order, so a repeat (job + sweeper + late payment) releases nothing twice.
 */
export async function expireOrderInTx(trx: Trx, orderId: string): Promise<boolean> {
  const expired = await applyTransition(trx, {
    orderId, transition: 'expire', timeGuard: 'at_or_after_expiry', event: { type: 'order_expired' },
  });
  if (!expired) return false;
  await releaseStock(trx, orderId);
  await releaseCoupon(trx, orderId);
  return true;
}

/** Called by the `order.expire` job; idempotent. */
export async function expireOrder(deps: Deps, input: { orderId: string }): Promise<'expired' | 'skipped'> {
  const expired = await withTransaction(deps.db, (trx) => expireOrderInTx(trx, input.orderId));
  return expired ? 'expired' : 'skipped';
}
