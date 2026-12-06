import { describe, expect, it, vi } from 'vitest';
import { withTransaction } from './transaction.js';
import type { Db, Trx } from '../db/database.js';

const trx = {} as Trx;
const fakeDb = {
  transaction: () => ({ execute: <T>(fn: (t: Trx) => Promise<T>) => fn(trx) }),
} as unknown as Db;

const pgError = (code: string) => Object.assign(new Error(`pg ${code}`), { code });

describe('withTransaction', () => {
  it('retries once on deadlock and returns the value', async () => {
    const fn = vi.fn().mockRejectedValueOnce(pgError('40P01')).mockResolvedValueOnce('ok');
    await expect(withTransaction(fakeDb, fn)).resolves.toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('retries serialization failures', async () => {
    const fn = vi.fn().mockRejectedValueOnce(pgError('40001')).mockResolvedValueOnce(1);
    await expect(withTransaction(fakeDb, fn)).resolves.toBe(1);
  });

  it('rethrows after retries are exhausted', async () => {
    const fn = vi.fn().mockRejectedValue(pgError('40P01'));
    await expect(withTransaction(fakeDb, fn, { retries: 2 })).rejects.toMatchObject({ code: '40P01' });
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('does not retry other errors', async () => {
    const fn = vi.fn().mockRejectedValue(pgError('23505'));
    await expect(withTransaction(fakeDb, fn)).rejects.toMatchObject({ code: '23505' });
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
