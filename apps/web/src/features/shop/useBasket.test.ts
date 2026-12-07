import { act, renderHook } from '@testing-library/react';
import { setSession } from '../../api/session-store';
import { useBasket } from './useBasket';
import { customerFixture } from '../../test/fixtures';

beforeEach(() => {
  localStorage.clear();
  setSession('token', customerFixture);
});

describe('useBasket', () => {
  it('clamps quantity to 1..100', () => {
    const { result } = renderHook(() => useBasket());
    act(() => result.current.add('p1'));
    act(() => result.current.setQuantity('p1', 150));
    expect(result.current.lines).toEqual([{ productId: 'p1', quantity: 100 }]);
    expect(JSON.parse(localStorage.getItem(`basket:${customerFixture.id}`) ?? '[]')).toEqual([{ productId: 'p1', quantity: 100 }]);
    act(() => result.current.setQuantity('p1', 0));
    expect(result.current.lines[0]?.quantity).toBe(1);
  });

  it('adds, increments, removes and clears; count is the number of lines', () => {
    const { result } = renderHook(() => useBasket());
    act(() => result.current.add('p1'));
    act(() => result.current.add('p1'));
    act(() => result.current.add('p2'));
    expect(result.current.lines).toEqual([{ productId: 'p1', quantity: 2 }, { productId: 'p2', quantity: 1 }]);
    expect(result.current.count).toBe(2);
    act(() => result.current.remove('p1'));
    expect(result.current.count).toBe(1);
    act(() => result.current.clear());
    expect(result.current.lines).toEqual([]);
  });

  it('never goes above the given stock limit', () => {
    const { result } = renderHook(() => useBasket());
    act(() => result.current.add('p1', 2));
    act(() => result.current.add('p1', 2));
    act(() => result.current.add('p1', 2));
    expect(result.current.lines).toEqual([{ productId: 'p1', quantity: 2 }]);
    act(() => result.current.setQuantity('p1', 9, 2));
    expect(result.current.lines[0]?.quantity).toBe(2);
  });

  it('keeps the same object for lines that did not change', () => {
    const { result } = renderHook(() => useBasket());
    act(() => result.current.add('p1'));
    act(() => result.current.add('p2'));
    const [p1Before] = result.current.lines;
    act(() => result.current.setQuantity('p2', 5));
    expect(result.current.lines[0]).toBe(p1Before);
    expect(result.current.lines[1]).toEqual({ productId: 'p2', quantity: 5 });
  });

  it('keeps baskets separate per customer', () => {
    const { result } = renderHook(() => useBasket());
    act(() => result.current.add('p1'));
    act(() => setSession('t2', { ...customerFixture, id: 'other' }));
    expect(result.current.lines).toEqual([]);
  });
});
