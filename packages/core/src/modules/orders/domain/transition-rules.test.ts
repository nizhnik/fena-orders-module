import { describe, expect, it } from 'vitest';
import { ALLOWED_STATUS_PAIRS, TRANSITIONS, nextPair, type TransitionName } from './transition-rules.js';

const names = Object.keys(TRANSITIONS) as TransitionName[];

describe('transition rules', () => {
  it('has the 9 allowed pairs', () => expect(ALLOWED_STATUS_PAIRS).toHaveLength(9));

  it('is closed: results are null or an allowed pair', () => {
    for (const t of names) {
      for (const from of ALLOWED_STATUS_PAIRS) {
        const next = nextPair(from, t);
        if (next !== null) expect(ALLOWED_STATUS_PAIRS).toContainEqual(next);
      }
    }
  });

  it('every declared from-pair is an allowed pair', () => {
    for (const t of names) for (const f of TRANSITIONS[t].from) expect(ALLOWED_STATUS_PAIRS).toContainEqual(f);
  });

  it('rejects request_refund on pending/awaiting', () => {
    expect(nextPair({ orderStatus: 'pending', paymentStatus: 'awaiting' }, 'request_refund')).toBeNull();
  });

  it('late payment refund keeps order cancelled', () => {
    expect(nextPair({ orderStatus: 'cancelled', paymentStatus: 'expired' }, 'late_payment_refund'))
      .toEqual({ orderStatus: 'cancelled', paymentStatus: 'refund_pending' });
  });

  it('late payment refund also applies to a customer-cancelled order', () => {
    expect(nextPair({ orderStatus: 'cancelled', paymentStatus: 'cancelled' }, 'late_payment_refund'))
      .toEqual({ orderStatus: 'cancelled', paymentStatus: 'refund_pending' });
  });

  it('refund_succeeded cancels a confirmed order', () => {
    expect(nextPair({ orderStatus: 'confirmed', paymentStatus: 'refund_pending' }, 'refund_succeeded'))
      .toEqual({ orderStatus: 'cancelled', paymentStatus: 'refunded' });
  });

  it('request_refund leaves order status unchanged', () => {
    expect(nextPair({ orderStatus: 'confirmed', paymentStatus: 'refund_failed' }, 'request_refund'))
      .toEqual({ orderStatus: 'confirmed', paymentStatus: 'refund_pending' });
  });
});
