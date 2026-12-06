import type { OrderEventType } from '@fena/contracts';
import type { Trx } from '../../db/database.js';

/** Appends one row to the order timeline (order_events is append-only). */
export async function recordOrderEvent(
  trx: Trx,
  orderId: string,
  type: OrderEventType,
  data: Record<string, unknown> = {},
): Promise<void> {
  await trx.insertInto('order_events')
    .values({ order_id: orderId, type, data: JSON.stringify(data) })
    .execute();
}
