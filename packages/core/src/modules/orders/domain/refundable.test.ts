import { describe, expect, it } from 'vitest';
import { isRefundable } from './refundable.js';

describe('isRefundable', () => {
  it('a paid order with money taken can be refunded', () =>
    expect(isRefundable({ paymentStatus: 'paid', totalMinor: 2400 })).toBe(true));
  it('a paid £0 order cannot: nothing was paid', () =>
    expect(isRefundable({ paymentStatus: 'paid', totalMinor: 0 })).toBe(false));
  it.each(['awaiting', 'expired', 'cancelled', 'refund_pending', 'refund_failed', 'refunded'] as const)(
    '%s cannot be refunded (a failed refund is retried, not requested again)', (paymentStatus) =>
      expect(isRefundable({ paymentStatus, totalMinor: 2400 })).toBe(false));
});
