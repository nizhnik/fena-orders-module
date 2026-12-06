import { useCallback, useState } from 'react';
import type { ApiError } from '../../api/client';

/** Applied coupon code plus the last coupon error; a failing coupon is dropped so the basket quote stays shown. */
export function useCoupon() {
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  const drop = useCallback((reason: ApiError) => {
    setError(reason);
    setCode(null);
  }, []);
  const apply = useCallback((value: string) => {
    setError(null);
    setCode(value.trim());
  }, []);
  const remove = useCallback(() => {
    setError(null);
    setCode(null);
  }, []);

  return { code, error, apply, remove, drop };
}
