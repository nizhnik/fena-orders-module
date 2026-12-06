import { ProductListResponse } from '@fena/contracts';
import { listCatalog, type Deps } from '@fena/core';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { currentCustomer } from '../plugins/request-context.js';

export const productRoutes: FastifyPluginAsyncZod<{ deps: Deps }> = async (app, { deps }) => {
  app.get('/products', {
    schema: { response: { 200: ProductListResponse } },
    config: { auth: true },
  }, async (request) => listCatalog(deps, currentCustomer(request)));
};
