import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resetDb, startTestDb } from '../../../test/db.js';
import { createCustomer, createOrderFixture, createProduct } from '../../../test/factories.js';
import type { Db } from '../../db/database.js';
import { DomainError } from '../../shared/errors.js';
import { withTransaction } from '../../shared/transaction.js';
import { releaseStock, reserveStock } from './reservations.js';

let db: Db;
let stop: () => Promise<void>;

beforeAll(async () => {
  ({ db, stop } = await startTestDb());
});
afterAll(async () => {
  await stop();
});
beforeEach(async () => {
  await resetDb(db);
});

const stockOf = async (id: string) =>
  (await db.selectFrom('products').select('in_stock').where('id', '=', id).executeTakeFirstOrThrow()).in_stock;

describe('reserveStock', () => {
  it('rejects with OUT_OF_STOCK naming the product when stock is short and no backorder', async () => {
    const p = await createProduct(db, { name: 'Oak Desk', in_stock: 1 });
    const attempt = withTransaction(db, (trx) =>
      reserveStock(trx, [{ productId: p.id, productName: p.name, quantity: 2 }]));
    await expect(attempt).rejects.toBeInstanceOf(DomainError);
    await expect(attempt).rejects.toMatchObject({
      code: 'OUT_OF_STOCK', details: { productId: p.id, productName: 'Oak Desk' },
    });
    expect(await stockOf(p.id)).toBe(1);
  });

  it('allows stock to go negative for backorder products', async () => {
    const p = await createProduct(db, { in_stock: 1, allow_selling_when_out_of_stock: true });
    await withTransaction(db, (trx) => reserveStock(trx, [{ productId: p.id, productName: p.name, quantity: 2 }]));
    expect(await stockOf(p.id)).toBe(-1);
  });

  it('rolls back earlier lines when a later line is out of stock', async () => {
    const a = await createProduct(db, { id: 'prod_a', in_stock: 5 });
    const b = await createProduct(db, { id: 'prod_b', in_stock: 0 });
    const attempt = withTransaction(db, (trx) => reserveStock(trx, [
      { productId: b.id, productName: b.name, quantity: 1 },
      { productId: a.id, productName: a.name, quantity: 2 },
    ]));
    await expect(attempt).rejects.toMatchObject({ code: 'OUT_OF_STOCK', details: { productId: 'prod_b' } });
    expect(await stockOf(a.id)).toBe(5);
  });

  it('race: 10 parallel reservations of the last unit → exactly one wins', async () => {
    const p = await createProduct(db, { in_stock: 1 });
    const results = await Promise.allSettled(Array.from({ length: 10 }, () =>
      withTransaction(db, (trx) => reserveStock(trx, [{ productId: p.id, productName: p.name, quantity: 1 }]))));
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(9);
    for (const r of rejected) expect(r.reason).toMatchObject({ code: 'OUT_OF_STOCK' });
    expect(await stockOf(p.id)).toBe(0);
  });
});

describe('releaseStock', () => {
  it('adds back the quantities of the order lines', async () => {
    const c = await createCustomer(db);
    const a = await createProduct(db, { in_stock: 3 });
    const b = await createProduct(db, { in_stock: -1, allow_selling_when_out_of_stock: true });
    const order = await createOrderFixture(db, {
      customerId: c.id,
      lines: [{ productId: a.id, quantity: 2, unitPriceMinor: 100 }, { productId: b.id, quantity: 4, unitPriceMinor: 100 }],
    });
    await withTransaction(db, (trx) => releaseStock(trx, order.id));
    expect(await stockOf(a.id)).toBe(5);
    expect(await stockOf(b.id)).toBe(3);
  });
});
