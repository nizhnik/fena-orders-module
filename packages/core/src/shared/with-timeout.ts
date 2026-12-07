/**
 * Rejects when `work` has not settled within `ms`. Used around provider calls so a hung call fails
 * (and the job retries) well before the job's `expireInSeconds` (60s) would expire it. The provider
 * call itself is not cancelled: its result is ignored, and the refund id / payment idempotency key
 * lets the provider dedupe the retry.
 */
export async function withTimeout<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
