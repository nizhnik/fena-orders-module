import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resetDb, startTestDb, type TestDb } from '../../../test/db.js';
import { findIdempotencyRecord, saveIdempotencyRecord } from './idempotency.repository.js';

let testDb: TestDb;

beforeAll(async () => {
  testDb = await startTestDb();
});
afterAll(async () => {
  await testDb.stop();
});
beforeEach(async () => {
  await resetDb(testDb.db);
});

const record = { scope: 'cust_1:/api/v1/orders', key: 'k1', requestHash: 'h1', responseStatus: 201, responseBody: { id: 'o1' } };

describe('idempotency repository', () => {
  it('returns null for an unknown (scope, key)', async () => {
    expect(await findIdempotencyRecord(testDb.db, 'cust_1:/api/v1/orders', 'nope')).toBeNull();
  });

  it('stores and reads back a response', async () => {
    await saveIdempotencyRecord(testDb.db, record);
    expect(await findIdempotencyRecord(testDb.db, record.scope, 'k1')).toEqual({
      requestHash: 'h1', responseStatus: 201, responseBody: { id: 'o1' },
    });
  });

  it('first write wins: a second save under the same (scope, key) is ignored', async () => {
    await saveIdempotencyRecord(testDb.db, record);
    await saveIdempotencyRecord(testDb.db, { ...record, requestHash: 'h2', responseBody: { id: 'o2' } });
    expect(await findIdempotencyRecord(testDb.db, record.scope, 'k1')).toMatchObject({ requestHash: 'h1' });
  });

  it('keys are scoped: the same key under another scope is independent', async () => {
    await saveIdempotencyRecord(testDb.db, record);
    expect(await findIdempotencyRecord(testDb.db, 'cust_2:/api/v1/orders', 'k1')).toBeNull();
  });
});
