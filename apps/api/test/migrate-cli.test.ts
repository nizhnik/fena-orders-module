import { startTestDb, type TestDb } from '@fena/core/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrateAndSeed } from '../src/migrate-cli.js';

let testDb: TestDb;
beforeAll(async () => { testDb = await startTestDb(); });
afterAll(async () => { await testDb.stop(); });

const count = async (table: 'customers' | 'products' | 'customer_coupons') =>
  Number((await testDb.db.selectFrom(table).select((eb) => eb.fn.countAll().as('n')).executeTakeFirstOrThrow()).n);

describe('migrateAndSeed', () => {
  it('is safe to run on every `docker compose up` (idempotent)', async () => {
    await migrateAndSeed(testDb.db);
    const first = [await count('customers'), await count('products'), await count('customer_coupons')];
    await migrateAndSeed(testDb.db);
    const second = [await count('customers'), await count('products'), await count('customer_coupons')];
    expect(first).toEqual([3, 8, 6]);
    expect(second).toEqual(first);
  });
});
