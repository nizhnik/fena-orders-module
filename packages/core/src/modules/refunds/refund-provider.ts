import { randomUUID } from 'node:crypto';
import type { RefundProvider } from '../../shared/ports.js';

export type { RefundProvider } from '../../shared/ports.js';

/** Simulated provider: fails with probability `getRate()` (read per call, so dev settings apply live). */
export function createSimulatedRefundProvider(
  getRate: () => Promise<number>,
  random: () => number = Math.random,
): RefundProvider {
  return {
    async refund() {
      if (random() < (await getRate())) throw new Error('Simulated refund provider failure');
      return { providerReference: `sim_ref_${randomUUID()}` };
    },
  };
}

export { createRefundInTx } from './create-refund.js';
