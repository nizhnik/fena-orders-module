import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';
import { DomainError } from './errors.js';
import { fixedClock } from './clock.js';

describe('loadConfig', () => {
  it('applies defaults', () => {
    const c = loadConfig({ DATABASE_URL: 'postgres://x' });
    expect(c.orderExpiryMinutes).toBe(10);
    expect(c.vatRatesBp).toEqual({ GB: 2000, IE: 2300 });
    expect(c.port).toBe(3000);
    expect(c.devToolsEnabled).toBe(false);
    expect(c.providerTimeoutMs).toBe(20_000);
    expect(c.smtp).toEqual({ host: 'localhost', port: 1025, from: 'orders@fena-shop.local' });
  });
  it('throws listing invalid keys', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
    expect(() => loadConfig({ DATABASE_URL: 'x', PORT: 'abc' })).toThrow(/PORT/);
    expect(() => loadConfig({ DATABASE_URL: 'x', PROVIDER_TIMEOUT_MS: '60000' })).toThrow(/PROVIDER_TIMEOUT_MS/);
  });
  it('reads VAT_RATES override', () => {
    const c = loadConfig({ DATABASE_URL: 'x', VAT_RATES: '{"GB":1000,"IE":2000}' });
    expect(c.vatRatesBp).toEqual({ GB: 1000, IE: 2000 });
  });
});

describe('kernel helpers', () => {
  it('DomainError carries code and details', () => {
    const e = new DomainError('VALIDATION_FAILED', 'bad', { a: 1 });
    expect(e.code).toBe('VALIDATION_FAILED');
    expect(e.details).toEqual({ a: 1 });
  });
  it('fixedClock returns the fixed time', () => {
    const d = new Date('2026-01-01T00:00:00Z');
    expect(fixedClock(d).now().toISOString()).toBe(d.toISOString());
  });
});
