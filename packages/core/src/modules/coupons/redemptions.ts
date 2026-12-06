import { sql } from 'kysely';
import type { Db, Trx } from '../../db/database.js';
import { DomainError } from '../../shared/errors.js';

const ACTIVE_UNIQUE_INDEX = 'coupon_redemptions_active_uq';

function isActiveRedemptionConflict(error: unknown): boolean {
  const e = error as { code?: unknown; constraint?: unknown } | null;
  return e?.code === '23505' && e.constraint === ACTIVE_UNIQUE_INDEX;
}

/** Inserts a `reserved` redemption; the partial unique index makes a concurrent second one fail. */
export async function reserveCoupon(
  trx: Trx,
  input: { customerId: string; code: string; orderId: string },
): Promise<void> {
  try {
    await trx.insertInto('coupon_redemptions').values({
      customer_id: input.customerId, code: input.code, order_id: input.orderId, status: 'reserved',
    }).execute();
  } catch (error) {
    if (!isActiveRedemptionConflict(error)) throw error;
    throw new DomainError('COUPON_ALREADY_USED', `Coupon ${input.code} has already been used`, { code: input.code });
  }
}

/** reserved → redeemed (on payment). No-op when the order has no reserved coupon. */
export async function redeemCoupon(trx: Trx, orderId: string): Promise<void> {
  await trx.updateTable('coupon_redemptions').set({ status: 'redeemed', updated_at: sql`now()` })
    .where('order_id', '=', orderId).where('status', '=', 'reserved').execute();
}

/** reserved → released (on expiry / cancel). A redeemed coupon stays redeemed. No-op when none. */
export async function releaseCoupon(trx: Trx, orderId: string): Promise<void> {
  await trx.updateTable('coupon_redemptions').set({ status: 'released', updated_at: sql`now()` })
    .where('order_id', '=', orderId).where('status', '=', 'reserved').execute();
}

export async function activeRedemptionCodes(db: Db | Trx, customerId: string): Promise<string[]> {
  const rows = await db.selectFrom('coupon_redemptions').select('code')
    .where('customer_id', '=', customerId).where('status', 'in', ['reserved', 'redeemed'])
    .orderBy('code').execute();
  return rows.map((r) => r.code);
}
