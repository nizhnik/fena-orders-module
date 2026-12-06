import { describe, expect, it, vi } from 'vitest';
import { withFailureInjection, type MailMessage } from './mailer.js';

const message: MailMessage = { to: 'a@b.c', subject: 's', html: 'h', text: 't', messageId: '<1@orders.local>' };

describe('withFailureInjection', () => {
  it('always throws at rate 1 and never delegates', async () => {
    const send = vi.fn(async () => undefined);
    const mailer = withFailureInjection({ send }, async () => 1);
    await expect(mailer.send(message)).rejects.toThrow('Simulated SMTP 451 temporary failure');
    expect(send).not.toHaveBeenCalled();
  });

  it('never throws at rate 0', async () => {
    const send = vi.fn(async () => undefined);
    await withFailureInjection({ send }, async () => 0, () => 0).send(message);
    expect(send).toHaveBeenCalledOnce();
  });

  it('reads the rate on every send', async () => {
    let rate = 0;
    const mailer = withFailureInjection({ send: async () => undefined }, async () => rate, () => 0.5);
    await mailer.send(message);
    rate = 1;
    await expect(mailer.send(message)).rejects.toThrow();
  });
});
