import { act, renderHook } from '@testing-library/react';
import { useIdempotencyKey } from './use-idempotency-key';

describe('useIdempotencyKey', () => {
  it('is stable until reset', () => {
    const { result, rerender } = renderHook(() => useIdempotencyKey());
    const first = result.current.key;
    rerender();
    expect(result.current.key).toBe(first);
    act(() => result.current.reset());
    expect(result.current.key).not.toBe(first);
  });
});
