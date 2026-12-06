import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
  CouponDto, CreateOrderRequest, CustomerDto, DevSettingsDto, ERROR_HTTP_STATUS, NotificationDto, OrderDetailDto,
  PaymentAttemptDto, PaymentStatus, ProductDto, QuoteDto, QuoteLineDto, QuoteRequest, RefundDto,
  UpdateDevSettingsRequest,
} from './index.js';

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

  it('money, rate and count fields reject fractions', () => {
    const schemas = {
      QuoteDto, QuoteLineDto, OrderDetailDto, PaymentAttemptDto, RefundDto, NotificationDto, ProductDto, CouponDto,
      CustomerDto, CreateOrderRequest,
    };
    const isCount = (key: string) => /(Minor|Bp)$|^(attempts|inStock|quantity)$/.test(key);
    for (const [name, schema] of Object.entries(schemas)) {
      const shape = schema.shape as Record<string, z.ZodType>;
      const keys = Object.keys(shape).filter(isCount);
      expect(keys.length, name).toBeGreaterThan(0);
      for (const key of keys) {
        expect([name, key, shape[key]?.safeParse(1.5).success]).toEqual([name, key, false]);
        expect([name, key, shape[key]?.safeParse(2).success]).toEqual([name, key, true]);
      }
    }
  });

  it('dev settings: rates are 0..1; the update is a strict partial', () => {
    expect(DevSettingsDto.safeParse({ emailFailureRate: 0.5, refundFailureRate: 1 }).success).toBe(true);
    expect(UpdateDevSettingsRequest.safeParse({ emailFailureRate: 1.1 }).success).toBe(false);
    expect(UpdateDevSettingsRequest.safeParse({ refundFailureRate: -0.1 }).success).toBe(false);
    expect(UpdateDevSettingsRequest.safeParse({ other: 1 }).success).toBe(false);
    expect(UpdateDevSettingsRequest.safeParse({}).success).toBe(true);
  });
});
