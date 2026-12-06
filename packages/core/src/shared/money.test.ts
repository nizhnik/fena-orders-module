import { describe, expect, it } from 'vitest';
import { applyBp, percentToBp, roundHalfUp } from './money.js';

describe('money', () => {
  it('applies basis points', () => {
    expect(applyBp(1000, 2000)).toBe(200);
    expect(applyBp(25, 2000)).toBe(5);
  });
  it('rounds half up', () => {
    expect(applyBp(5, 1000)).toBe(1);
    expect(applyBp(4, 1250)).toBe(1);
    expect(applyBp(3, 1000)).toBe(0);
  });
  it('rejects invalid input', () => {
    expect(() => roundHalfUp(-1, 2)).toThrow(RangeError);
    expect(() => roundHalfUp(1.5, 2)).toThrow(RangeError);
    expect(() => roundHalfUp(1, 0)).toThrow(RangeError);
  });
  it('converts percent to bp', () => {
    expect(percentToBp(12.5)).toBe(1250);
    expect(percentToBp(20)).toBe(2000);
  });
});
