import { describe, expect, it } from 'vitest';
import { withTimeout } from './with-timeout.js';

describe('withTimeout', () => {
  it('returns the result when the work settles in time', async () => {
    await expect(withTimeout(Promise.resolve(42), 50, 'x')).resolves.toBe(42);
    await expect(withTimeout(Promise.reject(new Error('boom')), 50, 'x')).rejects.toThrow('boom');
  });
  it('rejects with a labelled error when the work hangs', async () => {
    await expect(withTimeout(new Promise(() => undefined), 10, 'refund provider'))
      .rejects.toThrow('refund provider timed out after 10ms');
  });
});
