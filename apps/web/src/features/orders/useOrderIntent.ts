import type { OrderDetailDto } from '@fena/contracts';
import type { UseMutationResult } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '../../api/client';
import { useIdempotencyKey } from '../../api/use-idempotency-key';

type KeyedMutation<P> = UseMutationResult<OrderDetailDto, Error, P & { idempotencyKey: string }>;

const isNetworkError = (error: unknown): boolean => error instanceof ApiError && error.code === 'NETWORK';

/**
 * One user intent = one idempotency key: kept across retries after a network error, renewed after success.
 * A network error may mean the request landed, so we refetch the order instead of reporting a failure.
 */
export function useOrderIntent<P extends object>(mutation: KeyedMutation<P>, refetch: () => Promise<unknown>) {
  const { key, reset } = useIdempotencyKey();
  const [checking, setChecking] = useState(false);

  const run = (payload: P) => {
    setChecking(false);
    mutation.mutate({ ...payload, idempotencyKey: key }, {
      onSuccess: reset,
      onError: (error) => {
        if (!isNetworkError(error)) return;
        setChecking(true);
        void refetch().finally(() => setChecking(false));
      },
    });
  };

  const error = isNetworkError(mutation.error) ? null : mutation.error;
  return { run, isPending: mutation.isPending, checking, error };
}
