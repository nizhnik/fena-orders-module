import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createOrderFixture } from '@fena/core/testing';
import { buildApp } from '../src/app.js';
import { resetState, seedShop, startApi, type TestApi } from './support.js';

let api: TestApi;
let extraApps: FastifyInstance[] = [];

beforeAll(async () => {
  api = await startApi();
});
afterAll(async () => {
  await api.stop();
});
beforeEach(async () => {
  await resetState(api.testDb);
});
afterEach(async () => {
  await Promise.all(extraApps.map((a) => a.close()));
  extraApps = [];
});

async function appWith(config: Partial<TestApi['deps']['config']>): Promise<FastifyInstance> {
  const app = await buildApp({ ...api.deps, config: { ...api.deps.config, ...config } });
  extraApps.push(app);
  return app;
}

describe('health', () => {
  it('/healthz → 200 ok; /readyz → 200 when the DB answers', async () => {
    expect((await api.app.inject({ url: '/api/v1/healthz' })).json()).toEqual({ status: 'ok' });
    const ready = await api.app.inject({ url: '/api/v1/readyz' });
    expect([ready.statusCode, ready.json()]).toEqual([200, { status: 'ready' }]);
  });

  it('/readyz → 503 once shutdown has begun', async () => {
    const app = await appWith({});
    app.readiness.ready = false;
    const res = await app.inject({ url: '/api/v1/readyz' });
    expect([res.statusCode, res.json()]).toEqual([503, { status: 'not_ready' }]);
  });
});

describe('dev routes', () => {
  it('not registered in production → 404', async () => {
    const app = await appWith({ nodeEnv: 'production', devToolsEnabled: true });
    expect((await app.inject({ method: 'POST', url: '/api/v1/dev/orders/x/expire' })).statusCode).toBe(404);
  });

  it('not registered in development unless DEV_TOOLS_ENABLED → 404', async () => {
    const app = await appWith({ nodeEnv: 'development', devToolsEnabled: false });
    expect((await app.inject({ url: '/api/v1/dev/settings' })).statusCode).toBe(404);
  });

  it('in development with dev tools: expire, late approval and settings work', async () => {
    const app = await appWith({ nodeEnv: 'development', devToolsEnabled: true });
    const { alice, product } = await seedShop(api);
    const line = { productId: product.id, quantity: 1, unitPriceMinor: 1000 };
    const toExpire = await createOrderFixture(api.testDb.db, { customerId: alice.id, lines: [line] });
    const expired = await app.inject({ method: 'POST', url: `/api/v1/dev/orders/${toExpire.id}/expire` });
    expect([expired.statusCode, expired.json().paymentStatus]).toEqual([200, 'expired']);

    const late = await createOrderFixture(api.testDb.db, { customerId: alice.id, lines: [line] });
    const approved = await app.inject({ method: 'POST', url: `/api/v1/dev/orders/${late.id}/late-approval` });
    expect([approved.statusCode, approved.json().paymentStatus]).toEqual([200, 'refund_pending']);

    const put = await app.inject({ method: 'PUT', url: '/api/v1/dev/settings', payload: { emailFailureRate: 0.5 } });
    expect([put.statusCode, put.json()]).toEqual([200, { emailFailureRate: 0.5, refundFailureRate: 0 }]);
    expect((await app.inject({ url: '/api/v1/dev/settings' })).json()).toEqual({ emailFailureRate: 0.5, refundFailureRate: 0 });
    const invalid = await app.inject({ method: 'PUT', url: '/api/v1/dev/settings', payload: { refundFailureRate: 2 } });
    expect([invalid.statusCode, invalid.json().error.code]).toEqual([400, 'VALIDATION_FAILED']);
  });
});

describe('errors and security', () => {
  it('an unexpected error → 500 INTERNAL without stack or SQL', async () => {
    const app = await appWith({});
    app.get('/boom', async () => {
      throw new Error('relation "secret_table" does not exist: SELECT * FROM secret_table');
    });
    const res = await app.inject({ url: '/boom' });
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ error: { code: 'INTERNAL', message: 'Internal server error' } });
    expect(res.body).not.toMatch(/secret_table|at .*\.ts/);
  });

  it('sets security headers and allows only the web origin', async () => {
    const allowed = await api.app.inject({ url: '/api/v1/healthz', headers: { origin: 'http://localhost:5173' } });
    expect(allowed.headers['x-content-type-options']).toBe('nosniff');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    const other = await api.app.inject({ url: '/api/v1/healthz', headers: { origin: 'http://evil.test' } });
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('a body over 64kb → 413', async () => {
    const res = await api.app.inject({
      method: 'POST', url: '/api/v1/session', payload: { email: 'x'.repeat(70 * 1024) },
    });
    expect(res.statusCode).toBe(413);
    expect(res.json().error.code).toBe('VALIDATION_FAILED');
  });
});
