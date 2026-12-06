import type { Db, Trx } from '../../db/database.js';
import type { ProductRow } from '../../db/types.js';

export async function findProductsByIds(db: Db | Trx, ids: string[]): Promise<ProductRow[]> {
  if (ids.length === 0) return [];
  return db.selectFrom('products').selectAll().where('id', 'in', ids).orderBy('id').execute();
}

export async function listProducts(db: Db | Trx): Promise<ProductRow[]> {
  return db.selectFrom('products').selectAll().orderBy('id').execute();
}
