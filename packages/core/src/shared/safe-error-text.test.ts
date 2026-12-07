import { describe, expect, it } from 'vitest';
import { MAX_ERROR_TEXT_LENGTH, safeErrorText } from './safe-error-text.js';

describe('safeErrorText', () => {
  it('masks every email address, in any case and inside angle brackets', () => {
    expect(safeErrorText(new Error('550 5.1.1 <Alice.Smith+x@Example.co.uk>: user unknown; cc bob@test.io')))
      .toBe('550 5.1.1 <[email]>: user unknown; cc [email]');
  });
  it('accepts non-Error values and leaves text without addresses alone', () => {
    expect(safeErrorText('provider down')).toBe('provider down');
    expect(safeErrorText(42)).toBe('42');
  });
  it('masks before capping the length, so a cut-off address never leaks', () => {
    const text = `${'x'.repeat(MAX_ERROR_TEXT_LENGTH - 5)} alice@example.com`;
    const safe = safeErrorText(text);
    expect(safe).toHaveLength(MAX_ERROR_TEXT_LENGTH);
    expect(safe).not.toContain('alice');
  });
});
