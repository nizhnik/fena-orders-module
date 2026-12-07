import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ALICE_EMAIL, BOB_EMAIL, bearer, resetState, seedShop, startApi, tokenFor, type TestApi,
} from './support.js';

let api: TestApi;
let alice: string;
let bob: string;

beforeAll(async () => {
  api = await startApi();
});
afterAll(async () => {
  await api.stop();
});
beforeEach(async () => {
  await resetState(api.testDb);
  await seedShop(api);
  alice = await tokenFor(api, ALICE_EMAIL);
  bob = await tokenFor(api, BOB_EMAIL);
});

// 2 × 1000 GBP + 20% VAT
const orderBody = (overrides: Record<string, unknown> = {}) => ({
  email: ALICE_EMAIL, lines: [{ productId: 'prod_chair', quantity: 2 }], expectedTotalMinor: 2400, ...overrides,
});

const post = (url: string, token: string, payload?: object, key?: string) =>
  api.app.inject({
    method: 'POST', url: `/api/v1${url}`, payload,
    headers: { ...bearer(token), ...(key === undefined ? {} : { 'idempotency-key': key }) },
  });
const get = (url: string, token: string) => api.app.inject({ method: 'GET', url: `/api/v1${url}`, headers: bearer(token) });
const orderCount = async () => (await api.testDb.db.selectFrom('orders').select('id').execute()).length;

describe('idempotency', () => {
  it('POST /orders without Idempotency-Key → 400 IDEMPOTENCY_KEY_REQUIRED', async () => {
    const res = await post('/orders', alice, orderBody());
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
    expect(await orderCount()).toBe(0);
  });

  it('a key longer than 100 characters is rejected the same way', async () => {
    const res = await post('/orders', alice, orderBody(), 'k'.repeat(101));
    expect([res.statusCode, res.json().error.code]).toEqual([400, 'IDEMPOTENCY_KEY_REQUIRED']);
  });

  it('same key + same body twice → identical 201 bodies, the second marked replayed (Review Focus 1)', async () => {
    const first = await post('/orders', alice, orderBody(), 'key-1');
    const second = await post('/orders', alice, orderBody(), 'key-1');
    expect(first.statusCode).toBe(201);
    expect(first.headers['idempotent-replayed']).toBeUndefined();
    expect(second.statusCode).toBe(201);
    expect(second.headers['idempotent-replayed']).toBe('true');
    expect(second.body).toBe(first.body);
    expect(await orderCount()).toBe(1);
  });

  it('same key + different body → 422 IDEMPOTENCY_KEY_REUSED', async () => {
    await post('/orders', alice, orderBody(), 'key-1');
    const res = await post('/orders', alice, orderBody({ lines: [{ productId: 'prod_chair', quantity: 1 }], expectedTotalMinor: 1200 }), 'key-1');
    expect([res.statusCode, res.json().error.code]).toEqual([422, 'IDEMPOTENCY_KEY_REUSED']);
    expect(await orderCount()).toBe(1);
  });

  it('same key + different body sent concurrently → one 201, the other 422 IDEMPOTENCY_KEY_REUSED (M7)', async () => {
    const other = orderBody({ lines: [{ productId: 'prod_chair', quantity: 1 }], expectedTotalMinor: 1200 });
    const responses = await Promise.all([post('/orders', alice, orderBody(), 'key-c'), post('/orders', alice, other, 'key-c')]);
    const outcomes = responses.map((r) => (r.statusCode === 201 ? 201 : `${r.statusCode} ${r.json().error.code}`)).sort();
    expect(outcomes).toEqual([201, '422 IDEMPOTENCY_KEY_REUSED'].sort());
    expect(await orderCount()).toBe(1);
  });

  it('error responses are not stored: the same key works once the request is corrected', async () => {
    const stale = await post('/orders', alice, orderBody({ expectedTotalMinor: 999 }), 'key-1');
    expect(stale.statusCode).toBe(409);
    const ok = await post('/orders', alice, orderBody(), 'key-1');
    expect(ok.statusCode).toBe(201);
  });

  it('keys are scoped per customer and endpoint', async () => {
    const order = (await post('/orders', alice, orderBody(), 'shared')).json();
    const bobOrder = await post('/orders', bob, orderBody({ email: BOB_EMAIL, expectedTotalMinor: 2952 }), 'shared');
    expect(bobOrder.statusCode).toBe(201);
    const cancel = await post(`/orders/${order.id}/cancel`, alice, undefined, 'shared');
    expect(cancel.statusCode).toBe(200);
    expect(cancel.json()).toMatchObject({ orderStatus: 'cancelled', paymentStatus: 'cancelled' });
  });
});

describe('orders API', () => {
  it("Bob's token on Alice's order → 404 ORDER_NOT_FOUND (read and write)", async () => {
    const order = (await post('/orders', alice, orderBody(), 'k')).json();
    const read = await get(`/orders/${order.id}`, bob);
    expect([read.statusCode, read.json().error.code]).toEqual([404, 'ORDER_NOT_FOUND']);
    const cancel = await post(`/orders/${order.id}/cancel`, bob, undefined, 'k');
    expect([cancel.statusCode, cancel.json().error.code]).toEqual([404, 'ORDER_NOT_FOUND']);
    expect((await get('/orders', bob)).json().items).toEqual([]);
  });

  it("Bob's token on Alice's payment, refund and resend → 404 ORDER_NOT_FOUND, nothing recorded", async () => {
    const id = (await post('/orders', alice, orderBody(), 'k')).json().id as string;
    const pay = await post(`/orders/${id}/payment-attempts`, bob, { outcome: 'approved' }, 'k');
    expect([pay.statusCode, pay.json().error.code]).toEqual([404, 'ORDER_NOT_FOUND']);
    await post(`/orders/${id}/payment-attempts`, alice, { outcome: 'approved' }, 'pay');
    const refund = await post(`/orders/${id}/refunds`, bob, undefined, 'k');
    expect([refund.statusCode, refund.json().error.code]).toEqual([404, 'ORDER_NOT_FOUND']);
    const n = (await get(`/orders/${id}`, alice)).json().notifications[0];
    const resend = await post(`/orders/${id}/notifications/${n.id}/resend`, bob, undefined, 'k');
    expect([resend.statusCode, resend.json().error.code]).toEqual([404, 'ORDER_NOT_FOUND']);
    expect((await get(`/orders/${id}`, alice)).json()).toMatchObject({ paymentStatus: 'paid', paymentAttempts: [{}] });
  });

  it('a client-sent unitPriceMinor is rejected → 400 VALIDATION_FAILED', async () => {
    const res = await post('/orders', alice, orderBody({
      lines: [{ productId: 'prod_chair', quantity: 2, unitPriceMinor: 1 }],
    }), 'k');
    expect([res.statusCode, res.json().error.code]).toEqual([400, 'VALIDATION_FAILED']);
    expect(await orderCount()).toBe(0);
  });

  it('a malformed order id → 400 VALIDATION_FAILED', async () => {
    const res = await get('/orders/not-a-uuid', alice);
    expect([res.statusCode, res.json().error.code]).toEqual([400, 'VALIDATION_FAILED']);
  });

  it('stale expected total → 409 QUOTE_CHANGED', async () => {
    const res = await post('/orders', alice, orderBody({ expectedTotalMinor: 2000 }), 'k');
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { code: 'QUOTE_CHANGED', details: { totalMinor: 2400 } } });
  });

  it('full flow: session → quote → create → declined → approved → only refund is allowed', async () => {
    const session = await api.app.inject({ method: 'POST', url: '/api/v1/session', payload: { email: ALICE_EMAIL } });
    const token = session.json().token as string;
    const quote = await post('/orders/quote', token, { lines: [{ productId: 'prod_chair', quantity: 2 }], couponCode: ' welcome10 ' });
    expect(quote.statusCode).toBe(200);
    expect(quote.json()).toMatchObject({ couponCode: 'WELCOME10', totalMinor: 2160 });

    const created = await post('/orders', token, orderBody({ couponCode: ' welcome10 ', expectedTotalMinor: 2160 }), 'place-1');
    expect(created.statusCode).toBe(201);
    const id = created.json().id as string;
    expect(created.json()).toMatchObject({ orderStatus: 'pending', paymentStatus: 'awaiting' });

    const declined = await post(`/orders/${id}/payment-attempts`, token, { outcome: 'declined' }, 'pay-1');
    expect([declined.statusCode, declined.json().paymentStatus]).toEqual([200, 'awaiting']);
    const approved = await post(`/orders/${id}/payment-attempts`, token, { outcome: 'approved' }, 'pay-2');
    expect(approved.json()).toMatchObject({ orderStatus: 'confirmed', paymentStatus: 'paid' });

    const detail = await get(`/orders/${id}`, token);
    expect(detail.statusCode).toBe(200);
    expect(detail.json().allowedActions).toEqual(['request_refund']);
    expect(detail.json().paymentAttempts.map((a: { outcome: string }) => a.outcome)).toEqual(['declined', 'approved']);

    const list = await get('/orders?paymentStatus=paid', token);
    expect(list.json()).toMatchObject({ items: [{ id, paymentStatus: 'paid' }], nextCursor: null });

    const refund = await post(`/orders/${id}/refunds`, token, undefined, 'refund-1');
    expect([refund.statusCode, refund.json().paymentStatus]).toEqual([202, 'refund_pending']);
  });

  it('resend of a failed notification → 202 queued; both jobs carry the request id', async () => {
    const id = (await post('/orders', alice, orderBody(), 'k')).json().id as string;
    await post(`/orders/${id}/payment-attempts`, alice, { outcome: 'approved' }, 'pay');
    const requestIds = () => sql<{ request_id: string | null }>`
      SELECT data->>'requestId' AS request_id FROM pgboss.job WHERE name = 'notification.send'`.execute(api.testDb.db);
    expect((await requestIds()).rows).toEqual([{ request_id: expect.stringMatching(/^req-/) }]);
    await sql`DELETE FROM pgboss.job`.execute(api.testDb.db);
    await api.testDb.db.updateTable('notifications').set({ status: 'failed' }).execute();
    const n = (await get(`/orders/${id}`, alice)).json().notifications[0];
    const res = await post(`/orders/${id}/notifications/${n.id}/resend`, alice, undefined, 'resend');
    expect(res.statusCode).toBe(202);
    expect(res.json().notifications[0]).toMatchObject({ id: n.id, status: 'queued' });
    expect((await requestIds()).rows).toEqual([{ request_id: expect.stringMatching(/^req-/) }]);
  });
});
