import { randomUUID } from 'node:crypto';
import type { PaymentProvider } from '../../shared/ports.js';

export type { PaymentProvider } from '../../shared/ports.js';

/** Simulated open-banking provider: returns the outcome the customer chose in the UI (the idempotency key is unused: nothing is charged). */
export function createSimulatedPaymentProvider(): PaymentProvider {
  return {
    async authorise({ outcome }) {
      return {
        outcome,
        providerReference: `sim_pay_${randomUUID()}`,
        declineReason: outcome === 'declined' ? 'insufficient_funds' : null,
      };
    },
  };
}
