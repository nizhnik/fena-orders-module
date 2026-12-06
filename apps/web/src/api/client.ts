import { ErrorCode, ErrorResponse } from '@fena/contracts';
import type { ZodType } from 'zod';
import { clearSession, getSessionToken } from './session-store';

export const API_BASE = '/api/v1';
export const REQUEST_TIMEOUT_MS = 15_000;

export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode | 'NETWORK';
  readonly details?: Record<string, unknown>;

  constructor(init: { status: number; code: ErrorCode | 'NETWORK'; message: string; details?: Record<string, unknown> }) {
    super(init.message);
    this.name = 'ApiError';
    this.status = init.status;
    this.code = init.code;
    this.details = init.details;
  }
}

export type RequestOptions<T> = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  schema: ZodType<T>;
  idempotencyKey?: string;
};

function buildHeaders(hasBody: boolean, idempotencyKey?: string): Headers {
  const headers = new Headers({ accept: 'application/json' });
  const token = getSessionToken();
  if (token) headers.set('authorization', `Bearer ${token}`);
  if (hasBody) headers.set('content-type', 'application/json');
  if (idempotencyKey) headers.set('idempotency-key', idempotencyKey);
  return headers;
}

async function send(path: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(`${API_BASE}${path}`, { ...init, signal: controller.signal });
  } catch {
    throw new ApiError({ status: 0, code: 'NETWORK', message: 'Could not reach the server.' });
  } finally {
    clearTimeout(timer);
  }
}

async function toApiError(response: Response): Promise<ApiError> {
  const body = await response.json().catch(() => null);
  const parsed = ErrorResponse.safeParse(body);
  if (!parsed.success) {
    return new ApiError({ status: response.status, code: 'INTERNAL', message: 'Unexpected server response.' });
  }
  const { code, message, details } = parsed.data.error;
  return new ApiError({ status: response.status, code, message, details });
}

export async function apiRequest<T>(path: string, opts: RequestOptions<T>): Promise<T> {
  const hasBody = opts.body !== undefined;
  const response = await send(path, {
    method: opts.method ?? 'GET',
    headers: buildHeaders(hasBody, opts.idempotencyKey),
    body: hasBody ? JSON.stringify(opts.body) : undefined,
  });
  if (!response.ok) {
    if (response.status === 401) clearSession();
    throw await toApiError(response);
  }
  const payload: unknown = await response.json().catch(() => null);
  const parsed = opts.schema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiError({ status: response.status, code: 'INTERNAL', message: 'Unexpected server response.' });
  }
  return parsed.data;
}
