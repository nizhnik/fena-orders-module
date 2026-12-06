import type { Deps } from '@fena/core';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import errorsPlugin from './plugins/errors.js';
import { healthRoutes } from './plugins/health.js';
import idempotencyPlugin from './plugins/idempotency.js';
import requestContextPlugin from './plugins/request-context.js';
import securityPlugin, { BODY_LIMIT_BYTES } from './plugins/security.js';
import { devRoutes, devToolsEnabled } from './routes/dev.js';
import { orderRoutes } from './routes/orders.js';
import { productRoutes } from './routes/products.js';
import { sessionRoutes } from './routes/session.js';

export const API_PREFIX = '/api/v1';

/** HTTP edge: validate → resolve customer → idempotency → use case → map result/error. Used by server.ts and tests. */
export async function buildApp(deps: Deps): Promise<FastifyInstance> {
  const logger: FastifyBaseLogger = deps.logger;
  const app = Fastify({ loggerInstance: logger, bodyLimit: BODY_LIMIT_BYTES });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.decorate('readiness', { ready: true });

  await app.register(errorsPlugin);
  await app.register(securityPlugin, { config: deps.config });
  await app.register(requestContextPlugin, { deps });
  await app.register(idempotencyPlugin, { deps });

  await app.register(async (api) => {
    await api.register(healthRoutes, { deps });
    await api.register(sessionRoutes, { deps });
    await api.register(productRoutes, { deps });
    await api.register(orderRoutes, { deps });
    if (devToolsEnabled(deps.config)) await api.register(devRoutes, { deps });
  }, { prefix: API_PREFIX });
  return app;
}
