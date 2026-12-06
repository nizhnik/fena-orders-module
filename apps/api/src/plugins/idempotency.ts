import { createHash } from 'node:crypto';
import { DomainError, findIdempotencyRecord, saveIdempotencyRecord, type Deps } from '@fena/core';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import { canonicalJson } from '../lib/canonical-json.js';
import { currentCustomer } from './request-context.js';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** Requires an `Idempotency-Key`; successful responses are stored and replayed for the same key. */
    idempotent?: boolean;
  }
  interface FastifyRequest {
    idempotency: IdempotencyContext | null;
  }
}

interface IdempotencyContext {
  scope: string;
  key: string;
  requestHash: string;
}

const MAX_KEY_LENGTH = 100;
export const REPLAYED_HEADER = 'Idempotent-Replayed';

/** The key a route handler passes on to use cases that are idempotent themselves (createOrder, attemptPayment). */
export function idempotencyKeyOf(request: FastifyRequest): string {
  const key = request.headers['idempotency-key'];
  if (typeof key !== 'string' || key.trim() === '' || key.length > MAX_KEY_LENGTH) {
    throw new DomainError('IDEMPOTENCY_KEY_REQUIRED', `Idempotency-Key header (1–${MAX_KEY_LENGTH} characters) is required`);
  }
  return key;
}

/** Bound to customer + route pattern + request content (spec §10.5). */
function contextOf(request: FastifyRequest): IdempotencyContext {
  const requestHash = createHash('sha256')
    .update(canonicalJson({ params: request.params ?? {}, body: request.body ?? null }))
    .digest('hex');
  return { scope: `${currentCustomer(request).id}:${request.routeOptions.url}`, key: idempotencyKeyOf(request), requestHash };
}

async function replayOrContinue(deps: Deps, request: FastifyRequest, reply: FastifyReply) {
  if (!request.routeOptions.config.idempotent) return;
  const context = contextOf(request);
  const stored = await findIdempotencyRecord(deps.db, context.scope, context.key);
  if (!stored) {
    request.idempotency = context;
    return;
  }
  if (stored.requestHash !== context.requestHash) {
    throw new DomainError('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was already used for a different request');
  }
  return reply.code(stored.responseStatus ?? 200).header(REPLAYED_HEADER, 'true').send(stored.responseBody);
}

/** Stores 2xx responses only: a failed request may be retried with the same key. */
async function storeSuccess(deps: Deps, request: FastifyRequest, reply: FastifyReply, payload: unknown) {
  const context = request.idempotency;
  if (!context || reply.statusCode < 200 || reply.statusCode >= 300 || typeof payload !== 'string') return payload;
  try {
    await saveIdempotencyRecord(deps.db, {
      ...context, responseStatus: reply.statusCode, responseBody: JSON.parse(payload),
    });
  } catch (err) {
    // The use case already committed; a lost record only means a retry re-runs the (idempotent) use case.
    request.log.error({ err }, 'failed to store idempotency record');
  }
  return payload;
}

async function idempotencyPlugin(app: FastifyInstance, opts: { deps: Deps }): Promise<void> {
  app.decorateRequest('idempotency', null);
  app.addHook('preHandler', (request, reply) => replayOrContinue(opts.deps, request, reply));
  app.addHook('onSend', (request, reply, payload) => storeSuccess(opts.deps, request, reply, payload));
}

export default fp(idempotencyPlugin, { name: 'idempotency', dependencies: ['request-context'] });
