import { useCallback, useState } from 'react';

/** One key per user intent: keep it across retries, call reset() after success. */
export function useIdempotencyKey(): { key: string; reset: () => void } {
  const [key, setKey] = useState(() => crypto.randomUUID());
  const reset = useCallback(() => setKey(crypto.randomUUID()), []);
  return { key, reset };
}
