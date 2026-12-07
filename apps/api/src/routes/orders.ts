import { z } from 'zod';
import {
  CreateOrderRequest, OrderDetailDto, OrderListQuery, OrderListResponse, PaymentAttemptRequest, QuoteDto, QuoteRequest,
} from '@fena/contracts';
import {
  attemptPayment, cancelOrder, createOrder, getOrder, listOrders, quoteOrder, requestRefund, resendNotification,
  type Deps,
} from '@fena/core';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { idempotencyKeyOf } from '../plugins/idempotency.js';
import { currentCustomer } from '../plugins/request-context.js';

type OrderRoutes = FastifyPluginAsyncZod<{ deps: Deps }>;

const OrderParams = z.object({ id: z.uuid() }).strict();
const NotificationParams = z.object({ id: z.uuid(), nid: z.uuid() }).strict();
const command = { auth: true, idempotent: true } as const;

const orderQueries: OrderRoutes = async (app, { deps }) => {
  app.post('/orders/quote', {
    schema: { body: QuoteRequest, response: { 200: QuoteDto } }, config: { auth: true },
  }, async (request) => quoteOrder(deps, { customer: currentCustomer(request), request: request.body }));

  app.get('/orders', {
    schema: { querystring: OrderListQuery, response: { 200: OrderListResponse } }, config: { auth: true },
  }, async (request) => listOrders(deps, { customerId: currentCustomer(request).id, query: request.query }));

  app.get('/orders/:id', {
    schema: { params: OrderParams, response: { 200: OrderDetailDto } }, config: { auth: true },
  }, async (request) => getOrder(deps, { customerId: currentCustomer(request).id, orderId: request.params.id }));
};

const orderLifecycle: OrderRoutes = async (app, { deps }) => {
  app.post('/orders', {
    schema: { body: CreateOrderRequest, response: { 201: OrderDetailDto } }, config: command,
  }, async (request, reply) => {
    const order = await createOrder(deps, {
      customer: currentCustomer(request), request: request.body,
      idempotencyKey: idempotencyKeyOf(request), requestHash: request.idempotency?.requestHash, requestId: request.id,
    });
    return reply.code(201).send(order);
  });

  app.post('/orders/:id/payment-attempts', {
    schema: { params: OrderParams, body: PaymentAttemptRequest, response: { 200: OrderDetailDto } }, config: command,
  }, async (request) => attemptPayment(deps, {
    customerId: currentCustomer(request).id, orderId: request.params.id,
    outcome: request.body.outcome, idempotencyKey: idempotencyKeyOf(request), requestId: request.id,
  }));

  app.post('/orders/:id/cancel', {
    schema: { params: OrderParams, response: { 200: OrderDetailDto } }, config: command,
  }, async (request) => cancelOrder(deps, { customerId: currentCustomer(request).id, orderId: request.params.id }));
};

const orderAftercare: OrderRoutes = async (app, { deps }) => {
  app.post('/orders/:id/refunds', {
    schema: { params: OrderParams, response: { 202: OrderDetailDto } }, config: command,
  }, async (request, reply) => {
    const order = await requestRefund(deps, {
      customerId: currentCustomer(request).id, orderId: request.params.id, requestId: request.id,
    });
    return reply.code(202).send(order);
  });

  app.post('/orders/:id/notifications/:nid/resend', {
    schema: { params: NotificationParams, response: { 202: OrderDetailDto } }, config: command,
  }, async (request, reply) => {
    const order = await resendNotification(deps, {
      customerId: currentCustomer(request).id, orderId: request.params.id, notificationId: request.params.nid,
      requestId: request.id,
    });
    return reply.code(202).send(order);
  });
};

export const orderRoutes: OrderRoutes = async (app, opts) => {
  await app.register(orderQueries, opts);
  await app.register(orderLifecycle, opts);
  await app.register(orderAftercare, opts);
};
