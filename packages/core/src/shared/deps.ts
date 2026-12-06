import type { Logger } from 'pino';
import type { Db } from '../db/database.js';
import type { Clock } from './clock.js';
import type { Config } from './config.js';
import type { Mailer, PaymentProvider, RefundProvider } from './ports.js';
import type { Queue } from './queue.js';

export interface Deps {
  db: Db;
  clock: Clock;
  queue: Queue;
  mailer: Mailer;
  paymentProvider: PaymentProvider;
  refundProvider: RefundProvider;
  logger: Logger;
  config: Config;
}
