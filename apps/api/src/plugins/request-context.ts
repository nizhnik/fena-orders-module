import { DomainError, resolveSession, type CustomerWithCoupons, type Deps } from '@fena/core';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** Requires `Authorization: Bearer <session token>`; sets `request.customer`. */
    auth?: boolean;
  }
  interface FastifyRequest {
    customer: CustomerWithCoupons | null;
  }
}

const unauthenticated = () => new DomainError('UNAUTHENTICATED', 'Missing, invalid or expired session');

function bearerToken(header: string | undefined): string | null {
  const match = /^Bearer (\S+)$/.exec(header ?? '');
  return match?.[1] ?? null;
}

/** The signed-in customer of an `auth: true` route. */
export function currentCustomer(request: FastifyRequest): CustomerWithCoupons {
  if (!request.customer) throw unauthenticated();
  return request.customer;
}

/** Auth seam (spec §10.1): in production this is replaced by IdP/JWT verification; use cases stay unchanged. */
async function requestContextPlugin(app: FastifyInstance, opts: { deps: Deps }): Promise<void> {
  app.decorateRequest('customer', null);
  app.addHook('onRequest', async (request) => {
    if (!request.routeOptions.config.auth) return;
    const token = bearerToken(request.headers.authorization);
    if (!token) throw unauthenticated();
    request.customer = await resolveSession(opts.deps, token);
  });
}

export default fp(requestContextPlugin, { name: 'request-context' });
