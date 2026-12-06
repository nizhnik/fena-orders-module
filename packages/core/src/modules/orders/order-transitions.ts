import { sql, type RawBuilder } from 'kysely';
import type { OrderEventType } from '@fena/contracts';
import type { Trx } from '../../db/database.js';
import type { OrderRow } from '../../db/types.js';
import { incrementCustomerCounter } from '../customers/customers.repository.js';
import { recordOrderEvent } from '../events/record-order-event.js';
import { TRANSITIONS, type TransitionName } from './domain/transition-rules.js';

export type TimeGuard = 'before_expiry' | 'at_or_after_expiry';

export interface ApplyTransitionInput {
  orderId: string;
  transition: TransitionName;
  timeGuard?: TimeGuard;
  event: { type: OrderEventType; data?: Record<string, unknown> };
}

/** Transitions that mean the money arrived (a late approval too), so `paid_at` is set once. */
const SETS_PAID_AT: TransitionName[] = ['pay', 'late_payment_refund'];

const COUNTER: Partial<Record<TransitionName, 'completed_orders_count' | 'abandoned_orders_count'>> = {
  pay: 'completed_orders_count',
  expire: 'abandoned_orders_count',
  cancel: 'abandoned_orders_count',
};

function fromPairsCondition(transition: TransitionName): RawBuilder<boolean> {
  const pairs = TRANSITIONS[transition].from.map((p) => sql`(${p.orderStatus}, ${p.paymentStatus})`);
  return sql<boolean>`(order_status, payment_status) IN (${sql.join(pairs)})`;
}

function timeGuardCondition(guard: TimeGuard | undefined): RawBuilder<boolean> {
  if (guard === 'before_expiry') return sql<boolean>`expires_at > now()`;
  if (guard === 'at_or_after_expiry') return sql<boolean>`expires_at <= now()`;
  return sql<boolean>`true`;
}

/**
 * The only place order/payment statuses change: one guarded compare-and-set UPDATE (DB `now()` for
 * time guards), then — only if a row changed — the order event and customer counter in the same
 * transaction. Returns null when the order is not in a `from` state (or the time guard fails).
 */
export async function applyTransition(trx: Trx, input: ApplyTransitionInput): Promise<OrderRow | null> {
  const { to } = TRANSITIONS[input.transition];
  const cancels = to.orderStatus === 'cancelled';
  const row = await trx.updateTable('orders')
    .set({
      order_status: to.orderStatus ?? sql`order_status`,
      payment_status: to.paymentStatus,
      updated_at: sql`now()`,
      ...(SETS_PAID_AT.includes(input.transition) ? { paid_at: sql`coalesce(paid_at, now())` } : {}),
      ...(cancels ? { cancelled_at: sql`coalesce(cancelled_at, now())` } : {}),
    })
    .where('id', '=', input.orderId)
    .where(fromPairsCondition(input.transition))
    .where(timeGuardCondition(input.timeGuard))
    .returningAll()
    .executeTakeFirst();
  if (!row) return null;
  await recordOrderEvent(trx, row.id, input.event.type, input.event.data);
  const counter = COUNTER[input.transition];
  if (counter) await incrementCustomerCounter(trx, row.customer_id, counter);
  return row;
}
