import type { Mailer } from '../../shared/ports.js';

export type { MailMessage, Mailer } from '../../shared/ports.js';

/**
 * Dev-tool decorator: fails a send with probability `getRate()`. The rate is read from the
 * database on every send so the dev slider takes effect live across worker instances.
 */
export function withFailureInjection(
  mailer: Mailer,
  getRate: () => Promise<number>,
  random: () => number = Math.random,
): Mailer {
  return {
    async send(message) {
      if (random() < (await getRate())) throw new Error('Simulated SMTP 451 temporary failure');
      await mailer.send(message);
    },
  };
}
