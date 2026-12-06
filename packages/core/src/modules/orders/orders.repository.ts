import type { OrderDetailDto } from '@fena/contracts';
import type { Db, Trx } from '../../db/database.js';
import type { OrderRow } from '../../db/types.js';
import { DomainError } from '../../shared/errors.js';
import { toOrderDetailDto } from './order-mapper.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Order row, scoped to the customer when `customerId` is given; null for malformed ids too. */
export async function getOrderRow(db: Db | Trx, orderId: string, customerId?: string): Promise<OrderRow | null> {
  if (!UUID_RE.test(orderId)) return null;
  let query = db.selectFrom('orders').selectAll().where('id', '=', orderId);
  if (customerId !== undefined) query = query.where('customer_id', '=', customerId);
  return (await query.executeTakeFirst()) ?? null;
}

export async function loadOrderDetail(
  db: Db | Trx,
  input: { orderId: string; customerId?: string; now: Date },
): Promise<OrderDetailDto> {
  const order = await getOrderRow(db, input.orderId, input.customerId);
  if (!order) throw new DomainError('ORDER_NOT_FOUND', 'Order not found', { orderId: input.orderId });
  const [lines, attempts, refunds, notifications, events] = await Promise.all([
    db.selectFrom('order_lines').selectAll().where('order_id', '=', order.id).orderBy('product_id').execute(),
    db.selectFrom('payment_attempts').selectAll().where('order_id', '=', order.id)
      .orderBy('created_at').orderBy('id').execute(),
    db.selectFrom('refunds').selectAll().where('order_id', '=', order.id)
      .orderBy('requested_at').orderBy('id').execute(),
    db.selectFrom('notifications').selectAll().where('order_id', '=', order.id)
      .orderBy('created_at').orderBy('id').execute(),
    db.selectFrom('order_events').selectAll().where('order_id', '=', order.id).orderBy('id').execute(),
  ]);
  return toOrderDetailDto({ order, lines, attempts, refunds, notifications, events }, input.now);
}
