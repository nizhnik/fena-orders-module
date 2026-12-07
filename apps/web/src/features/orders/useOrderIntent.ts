import type { OrderDetailDto } from '@fena/contracts';
import type { UseMutationResult } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '../../api/client';
import { showToast, type Toast } from '../../lib/toast';
import { useIntentKey } from './useIntentKey';

type KeyedMutation<P> = UseMutationResult<OrderDetailDto, Error, P & { idempotencyKey: string }>;

const isNetworkError = (error: unknown): boolean => error instanceof ApiError && error.code === 'NETWORK';

/**
 * One intent signature = one idempotency key: kept across retries after a network error while the server
 * state is unchanged, renewed once the state moves on or after success.
 * A network error may mean the request landed, so we refetch the order instead of reporting a failure.
 */
export function useOrderIntent<P extends object>(mutation: KeyedMutation<P>,
  refetch: () => Promise<unknown>,
  signatureFor: (payload: P) => string,
  toastFor?: (order: OrderDetailDto) => Toast,
) {
  const intentKey = useIntentKey();
  const [checking, setChecking] = useState(false);

  const run = (payload: P) => {
    setChecking(false);
    mutation.mutate({ ...payload, idempotencyKey: intentKey.keyFor(signatureFor(payload)) }, {
      onSuccess: (order) => {
        intentKey.clear();
        if (toastFor) showToast(toastFor(order));
      },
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
