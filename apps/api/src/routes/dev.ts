import { z } from 'zod';
import { DevSettingsDto, OrderDetailDto, UpdateDevSettingsRequest } from '@fena/contracts';
import { forceExpire, getDevSettings, simulateLateApproval, updateDevSettings, type Config, type Deps } from '@fena/core';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

const OrderParams = z.object({ id: z.uuid() }).strict();

/** Spec §10.7: dev tools exist only in development with DEV_TOOLS_ENABLED=true. */
export const devToolsEnabled = (config: Config): boolean => config.nodeEnv === 'development' && config.devToolsEnabled;

/** Dev panel endpoints; deliberately not customer-scoped. */
export const devRoutes: FastifyPluginAsyncZod<{ deps: Deps }> = async (app, { deps }) => {
  app.post('/dev/orders/:id/expire', {
    schema: { params: OrderParams, response: { 200: OrderDetailDto } },
  }, async (request) => forceExpire(deps, { orderId: request.params.id }));

  app.post('/dev/orders/:id/late-approval', {
    schema: { params: OrderParams, response: { 200: OrderDetailDto } },
  }, async (request) => simulateLateApproval(deps, { orderId: request.params.id }));

  app.get('/dev/settings', {
    schema: { response: { 200: DevSettingsDto } },
  }, async () => getDevSettings(deps.db));

  app.put('/dev/settings', {
    schema: { body: UpdateDevSettingsRequest, response: { 200: DevSettingsDto } },
  }, async (request) => {
    await updateDevSettings(deps.db, request.body);
    return getDevSettings(deps.db);
  });
};
