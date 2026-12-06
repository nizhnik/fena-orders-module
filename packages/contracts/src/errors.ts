import { z } from 'zod';

export const ErrorCode = z.enum([
  'VALIDATION_FAILED', 'UNAUTHENTICATED', 'EMAIL_MISMATCH', 'CUSTOMER_NOT_FOUND', 'PRODUCT_NOT_FOUND',
  'PRODUCT_NOT_PRICED_IN_CURRENCY', 'OUT_OF_STOCK', 'COUPON_NOT_FOUND', 'COUPON_EXPIRED',
  'COUPON_NOT_APPLICABLE', 'COUPON_ALREADY_USED', 'QUOTE_CHANGED', 'ORDER_NOT_FOUND',
  'NOTIFICATION_NOT_FOUND', 'INVALID_TRANSITION', 'IDEMPOTENCY_KEY_REQUIRED',
  'IDEMPOTENCY_KEY_REUSED', 'RATE_LIMITED', 'INTERNAL',
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

/** Errors raised by a coupon; derived from ErrorCode so a new COUPON_ code is picked up automatically. */
export const COUPON_ERROR_CODES: readonly ErrorCode[] = ErrorCode.options.filter((code) => code.startsWith('COUPON_'));
export const isCouponErrorCode = (code: string): code is ErrorCode =>
  (COUPON_ERROR_CODES as readonly string[]).includes(code);

export const ERROR_HTTP_STATUS: Record<ErrorCode, number> = {
  VALIDATION_FAILED: 400,
  IDEMPOTENCY_KEY_REQUIRED: 400,
  UNAUTHENTICATED: 401,
  EMAIL_MISMATCH: 403,
  CUSTOMER_NOT_FOUND: 404,
  PRODUCT_NOT_FOUND: 404,
  COUPON_NOT_FOUND: 404,
  ORDER_NOT_FOUND: 404,
  NOTIFICATION_NOT_FOUND: 404,
  OUT_OF_STOCK: 409,
  COUPON_ALREADY_USED: 409,
  QUOTE_CHANGED: 409,
  INVALID_TRANSITION: 409,
  PRODUCT_NOT_PRICED_IN_CURRENCY: 422,
  COUPON_EXPIRED: 422,
  COUPON_NOT_APPLICABLE: 422,
  IDEMPOTENCY_KEY_REUSED: 422,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

export const ErrorResponse = z.object({
  error: z.object({
    code: ErrorCode,
    message: z.string(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});
export type ErrorResponse = z.infer<typeof ErrorResponse>;
