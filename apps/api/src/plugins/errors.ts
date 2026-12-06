import { ERROR_HTTP_STATUS, type ErrorCode, type ErrorResponse } from '@fena/contracts';
import { DomainError } from '@fena/core';
import type { FastifyError, FastifyInstance } from 'fastify';
import fp from 'fastify-plugin';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';

interface MappedError {
  status: number;
  body: ErrorResponse;
}

const errorBody = (code: ErrorCode, message: string, details?: Record<string, unknown>): ErrorResponse => ({
  error: { code, message, ...(details && { details }) },
});

/** Fastify's own client errors (malformed JSON, body too large, wrong content type …) keep their 4xx status. */
function isClientError(error: unknown): error is FastifyError & { statusCode: number } {
  const status = (error as { statusCode?: unknown } | null)?.statusCode;
  return typeof status === 'number' && status >= 400 && status < 500;
}

function mapError(error: unknown): MappedError | null {
  if (error instanceof DomainError) {
    return { status: ERROR_HTTP_STATUS[error.code], body: errorBody(error.code, error.message, error.details) };
  }
  if (hasZodFastifySchemaValidationErrors(error)) {
    const issues = error.validation.map((v) => ({ path: v.instancePath, message: v.message }));
    return {
      status: 400,
      body: errorBody('VALIDATION_FAILED', 'Request is invalid', { in: error.validationContext, issues }),
    };
  }
  if (isClientError(error)) return { status: error.statusCode, body: errorBody('VALIDATION_FAILED', error.message) };
  return null;
}

/** The only place errors become HTTP: DomainError → its status; anything unexpected → 500 INTERNAL, details logged only. */
async function errorsPlugin(app: FastifyInstance): Promise<void> {
  app.setErrorHandler((error, request, reply) => {
    const mapped = mapError(error);
    if (mapped) return reply.code(mapped.status).send(mapped.body);
    request.log.error({ err: error }, 'unhandled error');
    return reply.code(500).send(errorBody('INTERNAL', 'Internal server error'));
  });
}

export default fp(errorsPlugin, { name: 'errors' });
