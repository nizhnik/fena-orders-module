import type { Deps } from '@fena/core';
import { sql } from 'kysely';
import type { FastifyInstance } from 'fastify';

declare module 'fastify' {
  interface FastifyInstance {
    /** Flipped to false on SIGTERM so the load balancer stops routing before the server closes. */
    readiness: { ready: boolean };
  }
}

/** Liveness and readiness probes; exempt from rate limiting. */
export async function healthRoutes(app: FastifyInstance, opts: { deps: Deps }): Promise<void> {
  app.get('/healthz', { config: { rateLimit: false } }, async () => ({ status: 'ok' }));
  app.get('/readyz', { config: { rateLimit: false } }, async (request, reply) => {
    if (!app.readiness.ready) return reply.code(503).send({ status: 'not_ready' });
    try {
      await sql`select 1`.execute(opts.deps.db);
      return { status: 'ready' };
    } catch (err) {
      request.log.warn({ err }, 'readiness check failed');
      return reply.code(503).send({ status: 'not_ready' });
    }
  });
}
