import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ALICE_EMAIL, bearer, resetState, seedShop, startApi, tokenFor, type TestApi } from './support.js';

let api: TestApi;

beforeAll(async () => {
  api = await startApi();
});
afterAll(async () => {
  await api.stop();
});
beforeEach(async () => {
  await resetState(api.testDb);
  await seedShop(api);
});

const postSession = (email: unknown, remoteAddress = '127.0.0.1') =>
  api.app.inject({ method: 'POST', url: '/api/v1/session', payload: { email }, remoteAddress });

describe('POST /api/v1/session', () => {
  it('email with different case and whitespace → 200, same customer (Review Focus 4)', async () => {
    const res = await postSession('  Alice@Example.COM ');
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.token).toEqual(expect.any(String));
    expect(body.customer).toMatchObject({ id: 'cust_alice', email: ALICE_EMAIL, orderCurrency: 'GBP', vatRateBp: 2000 });
    expect(body.customer.coupons).toEqual([expect.objectContaining({ code: 'WELCOME10', available: true })]);
  });

  it('unknown email → 404 CUSTOMER_NOT_FOUND in the ErrorResponse shape', async () => {
    const res = await postSession('nobody@example.com');
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: { code: 'CUSTOMER_NOT_FOUND', message: expect.any(String) } });
  });

  it('missing email → 400 VALIDATION_FAILED with details', async () => {
    const res = await api.app.inject({ method: 'POST', url: '/api/v1/session', payload: {} });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatchObject({ code: 'VALIDATION_FAILED', details: { issues: expect.any(Array) } });
  });

  it('is rate limited to 10 per minute per client → 429 RATE_LIMITED', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 10; i++) statuses.push((await postSession(ALICE_EMAIL, '10.1.1.1')).statusCode);
    expect(statuses).toEqual(Array(10).fill(200));
    const limited = await postSession(ALICE_EMAIL, '10.1.1.1');
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toEqual({ error: { code: 'RATE_LIMITED', message: expect.any(String) } });
    expect((await postSession(ALICE_EMAIL, '10.1.1.2')).statusCode).toBe(200);
  });
});

describe('request context', () => {
  it('GET /orders without a token → 401 UNAUTHENTICATED', async () => {
    const res = await api.app.inject({ method: 'GET', url: '/api/v1/orders' });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHENTICATED');
  });

  it('unknown token or a non-Bearer header → 401', async () => {
    for (const authorization of ['Bearer not-a-token', 'Basic abc', 'Bearer ']) {
      const res = await api.app.inject({ method: 'GET', url: '/api/v1/products', headers: { authorization } });
      expect([authorization, res.statusCode]).toEqual([authorization, 401]);
    }
  });

  it('GET /products with a token → catalog priced in the customer currency', async () => {
    const res = await api.app.inject({ method: 'GET', url: '/api/v1/products', headers: bearer(await tokenFor(api, ALICE_EMAIL)) });
    expect(res.statusCode).toBe(200);
    expect(res.json().items).toEqual([
      expect.objectContaining({ id: 'prod_chair', currency: 'GBP', priceMinor: 1000, availability: 'in_stock' }),
    ]);
  });
});
