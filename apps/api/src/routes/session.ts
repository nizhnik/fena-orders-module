import { SessionRequest, SessionResponse } from '@fena/contracts';
import { createSession, type Deps } from '@fena/core';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { SESSION_RATE_LIMIT } from '../plugins/security.js';

export const sessionRoutes: FastifyPluginAsyncZod<{ deps: Deps }> = async (app, { deps }) => {
  app.post('/session', {
    schema: { body: SessionRequest, response: { 200: SessionResponse } },
    config: { rateLimit: SESSION_RATE_LIMIT },
  }, async (request) => createSession(deps, { email: request.body.email }));
};
