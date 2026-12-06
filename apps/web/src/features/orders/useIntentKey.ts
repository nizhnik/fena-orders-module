import { useRef } from 'react';

/**
 * One idempotency key per intent signature (action + target + the server state it acts on).
 * Stable while the signature is unchanged (safe network retry); new once the state moves on or after `clear()`.
 */
export function useIntentKey() {
  const current = useRef<{ signature: string; key: string } | null>(null);
  return {
    keyFor(signature: string): string {
      if (current.current?.signature !== signature) current.current = { signature, key: crypto.randomUUID() };
      return current.current.key;
    },
    clear() { current.current = null; },
  };
}
