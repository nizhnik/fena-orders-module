import { pino } from 'pino';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { loadConfig } from '../../shared/config.js';
import { systemClock } from '../../shared/clock.js';
import type { Deps } from '../../shared/deps.js';
import { resetDb, startTestDb, type TestDb } from '../../../test/db.js';
import { createCustomer } from '../../../test/factories.js';
import { createSession, toCustomerDto } from './create-session.js';
import { resolveSession } from './resolve-session.js';
import { hashToken } from './sessions.repository.js';

let t: TestDb;
let deps: Deps;

beforeAll(async () => {
  t = await startTestDb();
  deps = {
    db: t.db, clock: systemClock, logger: pino({ level: 'silent' }),
    config: loadConfig({ DATABASE_URL: t.url }),
  } as Deps;
});
afterAll(() => t.stop());
beforeEach(() => resetDb(t.db));

describe('sessions', () => {
  it('creates a session for a normalized email and resolves it', async () => {
    const alice = await createCustomer(t.db, { id: 'cust_alice', email: 'alice@example.com', name: 'Alice' });
    const res = await createSession(deps, { email: '  Alice@Example.COM ' });
    expect(res.customer).toMatchObject({ id: alice.id, name: 'Alice', vatRateBp: 2000 });
    const row = await t.db.selectFrom('sessions').selectAll().executeTakeFirstOrThrow();
    expect(row.token_hash).toBe(hashToken(res.token));
    expect(row.token_hash).not.toBe(res.token);
    expect((await resolveSession(deps, res.token)).id).toBe(alice.id);
  });

  it('rejects an unknown email', async () => {
    await expect(createSession(deps, { email: 'nobody@example.com' })).rejects.toMatchObject({ code: 'CUSTOMER_NOT_FOUND' });
  });

  it('rejects an unknown token', async () => {
    await expect(resolveSession(deps, 'random-token')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('rejects an expired session', async () => {
    await createCustomer(t.db, { email: 'alice@example.com' });
    const { token } = await createSession(deps, { email: 'alice@example.com' });
    await sql`UPDATE sessions SET expires_at = now() - interval '1 second'`.execute(t.db);
    await expect(resolveSession(deps, token)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('createSession reports coupon availability from active redemptions', async () => {
    const coupon = (code: string, expired = false) => ({ code, expired, discount_bp: 1000, category: null });
    const c = await createCustomer(t.db, {
      email: 'bob@example.com',
      coupons: [coupon('RESERVED'), coupon('REDEEMED'), coupon('RELEASED'), coupon('EXPIRED', true)],
    });
    await t.db.insertInto('coupon_redemptions').values([
      { customer_id: c.id, code: 'RESERVED', status: 'reserved' },
      { customer_id: c.id, code: 'REDEEMED', status: 'redeemed' },
      { customer_id: c.id, code: 'RELEASED', status: 'released' },
    ]).execute();
    const { customer } = await createSession(deps, { email: 'bob@example.com' });
    expect(customer.coupons.map((x) => [x.code, x.available])).toEqual([
      ['EXPIRED', false], ['REDEEMED', false], ['RELEASED', true], ['RESERVED', false],
    ]);
  });

  it('marks coupons unavailable when expired or actively redeemed', async () => {
    const c = await createCustomer(t.db, {
      coupons: [
        { code: 'A', expired: false, discount_bp: 1000, category: null },
        { code: 'B', expired: true, discount_bp: 1000, category: null },
        { code: 'C', expired: false, discount_bp: 500, category: null },
      ],
    });
    const full = await resolveSessionFor(c.email);
    const dto = toCustomerDto(full, ['C'], { GB: 2000, IE: 2300 });
    expect(dto.coupons.map((x) => [x.code, x.available])).toEqual([['A', true], ['B', false], ['C', false]]);
  });
});

async function resolveSessionFor(email: string) {
  const { token } = await createSession(deps, { email });
  return resolveSession(deps, token);
}
