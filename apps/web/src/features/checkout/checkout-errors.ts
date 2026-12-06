import { isCouponErrorCode } from '@fena/contracts';
import { ApiError } from '../../api/client';

export const isCouponError = (error: unknown): error is ApiError =>
  error instanceof ApiError && isCouponErrorCode(error.code);

export const hasCode = (error: unknown, code: ApiError['code']): error is ApiError =>
  error instanceof ApiError && error.code === code;

/** The product an OUT_OF_STOCK / PRODUCT_NOT_PRICED_IN_CURRENCY error is about, if any. */
export function problemProductId(error: unknown): string | null {
  if (!hasCode(error, 'OUT_OF_STOCK') && !hasCode(error, 'PRODUCT_NOT_PRICED_IN_CURRENCY')) return null;
  const id = (error as ApiError).details?.productId;
  return typeof id === 'string' ? id : null;
}
