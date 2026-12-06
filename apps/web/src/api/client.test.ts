import type { CustomerDto } from '@fena/contracts';
import { z } from 'zod';
import { ApiError, apiRequest } from './client';
import { getSessionToken, setSession } from './session-store';

const customer: CustomerDto = {
  id: 'c1', name: 'Ann', email: 'a@b.co', deliveryCountry: 'GB', orderCurrency: 'GBP', vatRateBp: 2000, coupons: [],
};
const schema = z.object({ ok: z.boolean() });
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('apiRequest', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sends auth + idempotency headers and parses the body', async () => {
    setSession('tok', customer);
    fetchMock.mockResolvedValue(json(200, { ok: true }));
    const result = await apiRequest('/orders', { method: 'POST', body: { a: 1 }, schema, idempotencyKey: 'k1' });
    expect(result).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/orders');
    const headers = new Headers(init.headers);
    expect(headers.get('authorization')).toBe('Bearer tok');
    expect(headers.get('idempotency-key')).toBe('k1');
    expect(headers.get('content-type')).toBe('application/json');
    expect(init.body).toBe('{"a":1}');
  });

  it('maps error bodies to ApiError', async () => {
    fetchMock.mockResolvedValue(
      json(409, { error: { code: 'OUT_OF_STOCK', message: 'No stock', details: { productName: 'Oak chair' } } }),
    );
    await expect(apiRequest('/orders', { schema })).rejects.toMatchObject({
      status: 409, code: 'OUT_OF_STOCK', message: 'No stock', details: { productName: 'Oak chair' },
    });
  });

  it('clears the session on 401', async () => {
    setSession('tok', customer);
    fetchMock.mockResolvedValue(json(401, { error: { code: 'UNAUTHENTICATED', message: 'no' } }));
    await expect(apiRequest('/orders', { schema })).rejects.toBeInstanceOf(ApiError);
    expect(getSessionToken()).toBeNull();
  });

  it('maps fetch failure to NETWORK', async () => {
    fetchMock.mockRejectedValue(new TypeError('failed'));
    await expect(apiRequest('/x', { schema })).rejects.toMatchObject({ code: 'NETWORK' });
  });

  it('maps unparsable error bodies to INTERNAL', async () => {
    fetchMock.mockResolvedValue(new Response('<html>', { status: 502 }));
    await expect(apiRequest('/x', { schema })).rejects.toMatchObject({ status: 502, code: 'INTERNAL' });
  });

  it('times out after 15s as NETWORK', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation((_url: string, init: RequestInit) => new Promise((_res, rej) => {
      init.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')));
    }));
    const assertion = expect(apiRequest('/x', { schema })).rejects.toMatchObject({ code: 'NETWORK' });
    await vi.advanceTimersByTimeAsync(15_000);
    await assertion;
    vi.useRealTimers();
  });
});
