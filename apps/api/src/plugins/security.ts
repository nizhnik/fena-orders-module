import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { DomainError, type Config } from '@fena/core';
import type { FastifyInstance } from 'fastify';
import fp from 'fastify-plugin';
import { REPLAYED_HEADER } from './idempotency.js';

export const BODY_LIMIT_BYTES = 64 * 1024;
/** Stricter on POST /session to slow down email enumeration (spec §10.5). */
export const SESSION_RATE_LIMIT = { max: 10, timeWindow: '1 minute' };

async function securityPlugin(app: FastifyInstance, opts: { config: Config }): Promise<void> {
  await app.register(helmet);
  await app.register(cors, { origin: [opts.config.webOrigin], exposedHeaders: [REPLAYED_HEADER] });
  await app.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
    errorResponseBuilder: (_request, context) =>
      new DomainError('RATE_LIMITED', `Too many requests; retry in ${context.after}`),
  });
}

export default fp(securityPlugin, { name: 'security' });
