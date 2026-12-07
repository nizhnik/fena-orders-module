import { describe, expect, it } from 'vitest';
import { createSimulatedPaymentProvider } from './payment-provider.js';

const input = { orderId: 'o1', amountMinor: 1200, currency: 'GBP' as const, idempotencyKey: 'k1' };

describe('createSimulatedPaymentProvider', () => {
  it('approves with a sim_pay_ reference and no decline reason', async () => {
    const result = await createSimulatedPaymentProvider().authorise({ ...input, outcome: 'approved' });
    expect(result).toEqual({
      outcome: 'approved', providerReference: expect.stringMatching(/^sim_pay_[0-9a-f-]{36}$/), declineReason: null,
    });
  });

  it('declines with insufficient_funds', async () => {
    const result = await createSimulatedPaymentProvider().authorise({ ...input, outcome: 'declined' });
    expect(result).toMatchObject({ outcome: 'declined', declineReason: 'insufficient_funds' });
  });
});
