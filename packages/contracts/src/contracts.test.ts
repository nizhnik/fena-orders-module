import { describe, expect, it } from 'vitest';
import { ERROR_HTTP_STATUS, PaymentStatus, QuoteRequest } from './index.js';

describe('contracts', () => {
  it('PaymentStatus has the 7 values in order', () => {
    expect(PaymentStatus.options).toEqual([
      'awaiting', 'paid', 'expired', 'cancelled', 'refund_pending', 'refund_failed', 'refunded',
    ]);
  });

  it('maps error codes to HTTP statuses', () => {
    expect(ERROR_HTTP_STATUS.QUOTE_CHANGED).toBe(409);
    expect(ERROR_HTTP_STATUS.COUPON_NOT_APPLICABLE).toBe(422);
    expect(ERROR_HTTP_STATUS.EMAIL_MISMATCH).toBe(403);
  });

  it('QuoteRequest rejects quantity outside 1..100', () => {
    expect(QuoteRequest.safeParse({ lines: [{ productId: 'p', quantity: 0 }] }).success).toBe(false);
    expect(QuoteRequest.safeParse({ lines: [{ productId: 'p', quantity: 101 }] }).success).toBe(false);
    expect(QuoteRequest.safeParse({ lines: [{ productId: 'p', quantity: 100 }] }).success).toBe(true);
  });

  it('QuoteRequest rejects unknown fields', () => {
    const r = QuoteRequest.safeParse({ lines: [{ productId: 'p', quantity: 1 }], price: 1 });
    expect(r.success).toBe(false);
  });
});
