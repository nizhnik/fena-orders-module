import type { PgBoss } from 'pg-boss';
import { createDb } from '../db/database.js';
import { getDevSettings, type DevSettings } from '../modules/dev/dev-settings.repository.js';
import { withFailureInjection } from '../modules/notifications/mailer.js';
import { createSmtpMailer } from '../modules/notifications/smtp-mailer.js';
import { createSimulatedPaymentProvider } from '../modules/payments/payment-provider.js';
import { createSimulatedRefundProvider } from '../modules/refunds/refund-provider.js';
import { systemClock } from './clock.js';
import type { Config } from './config.js';
import type { Deps } from './deps.js';
import { createLogger } from './logger.js';
import { createQueue } from './queue.js';

/** Production wiring shared by the API and the worker: real DB, SMTP and simulated providers. */
export function buildDeps(config: Config, boss: PgBoss): Deps {
  const logger = createLogger(config);
  const db = createDb(config.databaseUrl, (error) => logger.error({ err: error }, 'postgres idle client error'));
  const devRate = (key: keyof DevSettings) => async () => (await getDevSettings(db))[key];
  return {
    db, clock: systemClock, queue: createQueue(boss), logger, config,
    mailer: withFailureInjection(createSmtpMailer(config), devRate('emailFailureRate')),
    paymentProvider: createSimulatedPaymentProvider(),
    refundProvider: createSimulatedRefundProvider(devRate('refundFailureRate')),
  };
}
