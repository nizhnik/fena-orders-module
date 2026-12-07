import { describe, expect, it, vi } from 'vitest';
import { createPool } from './database.js';

describe('createPool', () => {
  it('reports an idle-client error instead of crashing the process', async () => {
    const onError = vi.fn();
    const pool = createPool('postgres://user:pw@localhost:1/none', onError);
    const error = new Error('terminating connection due to administrator command');
    expect(() => pool.emit('error', error)).not.toThrow();
    expect(onError).toHaveBeenCalledWith(error);
    await pool.end();
  });
});
