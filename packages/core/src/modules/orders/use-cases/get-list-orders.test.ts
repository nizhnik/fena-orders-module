import type { PgBoss } from 'pg-boss';
import { sql } from 'kysely';
import { OrderListQuery } from '@fena/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resetDb, startTestDb, type TestDb } from '../../../../test/db.js';
import { createTestDeps } from '../../../../test/deps.js';
import { createCustomer, createOrderFixture, createProduct } from '../../../../test/factories.js';
import type { Deps } from '../../../shared/deps.js';
import { getOrder } from './get-order.js';
import { listOrders } from './list-orders.js';

let testDb: TestDb;
let deps: Deps & { boss: PgBoss };

beforeAll(async () => {
  testDb = await startTestDb();
  deps = await createTestDeps(testDb.db, testDb.url);
});
afterAll(async () => {
  await deps.boss.stop();
  await testDb.stop();
});
beforeEach(async () => {
  await resetDb(testDb.db);
  await sql`DELETE FROM pgboss.job`.execute(testDb.db);
});

async function ordersFor(count: number, paid: (i: number) => boolean = () => false) {
  const customer = await createCustomer(testDb.db);
  const product = await createProduct(testDb.db);
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const order = await createOrderFixture(testDb.db, {
      customerId: customer.id, lines: [{ productId: product.id, quantity: 1, unitPriceMinor: 1000 }],
      ...(paid(i) ? { orderStatus: 'confirmed' as const, paymentStatus: 'paid' as const } : {}),
    });
    ids.push(order.id);
  }
  return { customer, ids };
}

const query = (q: Partial<OrderListQuery> = {}) => OrderListQuery.parse(q);

describe('getOrder', () => {
  it("returns the caller's order detail and hides other customers' orders", async () => {
    const { customer, ids } = await ordersFor(1);
    const other = await createCustomer(testDb.db);
    const detail = await getOrder(deps, { customerId: customer.id, orderId: ids[0] as string });
    expect(detail).toMatchObject({ id: ids[0], orderStatus: 'pending', paymentStatus: 'awaiting' });
    await expect(getOrder(deps, { customerId: other.id, orderId: ids[0] as string }))
      .rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
  });
});

describe('listOrders', () => {
  it('pages newest first with a keyset cursor (20 + cursor, then 5 + null)', async () => {
    const { customer, ids } = await ordersFor(25);
    await ordersFor(2); // another customer's orders never appear
    const first = await listOrders(deps, { customerId: customer.id, query: query() });
    expect(first.items).toHaveLength(20);
    expect(first.nextCursor).toEqual(expect.any(String));
    const second = await listOrders(deps, { customerId: customer.id, query: query({ cursor: first.nextCursor as string }) });
    expect(second.items).toHaveLength(5);
    expect(second.nextCursor).toBeNull();

    const listed = [...first.items, ...second.items].map((o) => o.id);
    expect(new Set(listed)).toEqual(new Set(ids));
    const created = [...first.items, ...second.items].map((o) => o.createdAt);
    expect(created).toEqual([...created].sort().reverse());
    expect(first.items[0]).toEqual({
      id: expect.any(String), reference: expect.stringMatching(/^FN-/), createdAt: expect.any(String),
      currency: 'GBP', totalMinor: 1200, orderStatus: 'pending', paymentStatus: 'awaiting',
    });
  });

  it('keeps a stable order among orders with the same created_at', async () => {
    const { customer, ids } = await ordersFor(5);
    await sql`UPDATE orders SET created_at = '2026-01-01T00:00:00.123456Z'`.execute(testDb.db);
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await listOrders(deps, { customerId: customer.id, query: query({ limit: 2, cursor }) });
      seen.push(...page.items.map((o) => o.id));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(seen).toEqual([...ids].sort().reverse());
  });

  it('filters by payment status and order status', async () => {
    const { customer } = await ordersFor(6, (i) => i % 2 === 0);
    const paid = await listOrders(deps, { customerId: customer.id, query: query({ paymentStatus: 'paid' }) });
    expect(paid.items).toHaveLength(3);
    expect(paid.items.every((o) => o.paymentStatus === 'paid')).toBe(true);
    const pending = await listOrders(deps, { customerId: customer.id, query: query({ orderStatus: 'pending' }) });
    expect(pending.items).toHaveLength(3);
  });

  it('rejects a malformed cursor with VALIDATION_FAILED', async () => {
    const { customer } = await ordersFor(1);
    const bad = Buffer.from(JSON.stringify({ createdAt: 'yesterday', id: 'x' })).toString('base64url');
    for (const cursor of ['not-a-cursor', bad]) {
      await expect(listOrders(deps, { customerId: customer.id, query: query({ cursor }) }))
        .rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    }
  });
});
