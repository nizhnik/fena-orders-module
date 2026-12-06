import { ApiError } from '../api/client';
import { shouldRetryQuery } from './query-retry';

const error = (status: number, code: ApiError['code']) => new ApiError({ status, code, message: 'x' });

describe('shouldRetryQuery', () => {
  it('never retries client errors', () => {
    expect(shouldRetryQuery(0, error(422, 'COUPON_EXPIRED'))).toBe(false);
    expect(shouldRetryQuery(0, error(409, 'OUT_OF_STOCK'))).toBe(false);
  });
  it('retries network and server errors once', () => {
    expect(shouldRetryQuery(0, error(0, 'NETWORK'))).toBe(true);
    expect(shouldRetryQuery(0, error(500, 'INTERNAL'))).toBe(true);
    expect(shouldRetryQuery(1, error(500, 'INTERNAL'))).toBe(false);
  });
});
