import { sql } from 'kysely';
import type { FastifyInstance } from 'fastify';
import { createSession, type Config, type Deps } from '@fena/core';
import { createCustomer, createProduct, createTestDeps, resetDb, startTestDb, type TestDb } from '@fena/core/testing';
import { buildApp } from '../src/app.js';

export interface TestApi {
  app: FastifyInstance;
  deps: Deps;
  testDb: TestDb;
  stop(): Promise<void>;
}

/** Real Postgres (Testcontainers) + real pg-boss + `buildApp`; one per test file. */
export async function startApi(config: Partial<Config> = {}): Promise<TestApi> {
  const testDb = await startTestDb();
  const base = await createTestDeps(testDb.db, testDb.url);
  const deps: Deps = { ...base, config: { ...base.config, ...config } };
  const app = await buildApp(deps);
  return {
    app,
    deps,
    testDb,
    async stop() {
      await app.close();
      await base.boss.stop();
      await testDb.stop();
    },
  };
}

export async function resetState(testDb: TestDb): Promise<void> {
  await resetDb(testDb.db);
  await sql`DELETE FROM pgboss.job`.execute(testDb.db);
}

export const ALICE_EMAIL = 'alice@example.com';
export const BOB_EMAIL = 'bob@example.com';

/** Alice (GB/GBP, coupon WELCOME10), Bob (IE/EUR) and one in-stock product priced in both currencies. */
export async function seedShop(api: TestApi) {
  const alice = await createCustomer(api.testDb.db, {
    id: 'cust_alice', name: 'Alice', email: ALICE_EMAIL,
    coupons: [{ code: 'WELCOME10', expired: false, discount_bp: 1000, category: null }],
  });
  const bob = await createCustomer(api.testDb.db, {
    id: 'cust_bob', name: 'Bob', email: BOB_EMAIL, delivery_country: 'IE', order_currency: 'EUR',
  });
  const product = await createProduct(api.testDb.db, { id: 'prod_chair', in_stock: 10, price_gbp_minor: 1000 });
  return { alice, bob, product };
}

/** Session token via the use case, so tests stay clear of the strict /session rate limit. */
export async function tokenFor(api: TestApi, email: string): Promise<string> {
  return (await createSession(api.deps, { email })).token;
}

export const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
