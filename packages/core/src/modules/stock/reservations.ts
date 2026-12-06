import { sql } from 'kysely';
import type { Trx } from '../../db/database.js';
import { DomainError } from '../../shared/errors.js';

export interface StockLine {
  productId: string;
  productName: string;
  quantity: number;
}

const byProductId = <T extends { productId: string }>(a: T, b: T) =>
  a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0;

/**
 * Atomic conditional decrement per product, in ascending product id order (deterministic lock
 * order → no deadlocks between concurrent orders). Backorder products may go negative.
 */
export async function reserveStock(trx: Trx, lines: StockLine[]): Promise<void> {
  for (const line of [...lines].sort(byProductId)) {
    const updated = await trx.updateTable('products')
      .set((eb) => ({ in_stock: eb('in_stock', '-', line.quantity) }))
      .where('id', '=', line.productId)
      .where((eb) => eb.or([eb('in_stock', '>=', line.quantity), eb('allow_selling_when_out_of_stock', '=', true)]))
      .returning('id')
      .executeTakeFirst();
    if (!updated) {
      throw new DomainError('OUT_OF_STOCK', `${line.productName} is out of stock`, {
        productId: line.productId,
        productName: line.productName,
      });
    }
  }
}

/** Adds the order's line quantities back to stock (same ascending lock order). */
export async function releaseStock(trx: Trx, orderId: string): Promise<void> {
  const lines = await trx.selectFrom('order_lines').select(['product_id', 'quantity'])
    .where('order_id', '=', orderId).execute();
  const sorted = lines.map((l) => ({ productId: l.product_id, quantity: l.quantity })).sort(byProductId);
  for (const line of sorted) {
    await trx.updateTable('products')
      .set({ in_stock: sql`in_stock + ${line.quantity}` })
      .where('id', '=', line.productId)
      .execute();
  }
}
