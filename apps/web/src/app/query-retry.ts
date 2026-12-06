import { ApiError } from '../api/client';

/** Retry once, and only for network failures and 5xx; 4xx answers (coupon, stock, ...) are final. */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= 1) return false;
  return !(error instanceof ApiError) || error.status === 0 || error.status >= 500;
}
