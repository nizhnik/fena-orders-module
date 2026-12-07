import { z } from 'zod';
import type { DeliveryCountry } from '@fena/contracts';

export interface Config {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  databaseUrl: string;
  webOrigin: string;
  orderExpiryMinutes: number;
  vatRatesBp: Record<DeliveryCountry, number>;
  smtp: { host: string; port: number; from: string };
  devToolsEnabled: boolean;
  logLevel: string;
  /** Upper bound for one payment/refund provider call; must stay below the job expiry (60s). */
  providerTimeoutMs: number;
}

const DEFAULT_VAT_RATES_BP: Record<DeliveryCountry, number> = { GB: 2000, IE: 2300 };

const jsonVatRates = z
  .string()
  .transform((s, ctx) => {
    try {
      return JSON.parse(s) as unknown;
    } catch {
      ctx.addIssue({ code: 'custom', message: 'must be valid JSON' });
      return z.NEVER;
    }
  })
  .pipe(z.object({ GB: z.number().int().min(0), IE: z.number().int().min(0) }));

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().min(1),
  WEB_ORIGIN: z.string().min(1).default('http://localhost:5173'),
  ORDER_EXPIRY_MINUTES: z.coerce.number().int().min(1).default(10),
  VAT_RATES: jsonVatRates.optional(),
  SMTP_HOST: z.string().min(1).default('localhost'),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
  MAIL_FROM: z.string().min(1).default('orders@fena-shop.local'),
  DEV_TOOLS_ENABLED: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  LOG_LEVEL: z.string().min(1).default('info'),
  PROVIDER_TIMEOUT_MS: z.coerce.number().int().min(1).max(55_000).default(20_000),
});

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const keys = [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? '?')))];
    const detail = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid configuration (${keys.join(', ')}): ${detail}`);
  }
  const e = parsed.data;
  return {
    nodeEnv: e.NODE_ENV,
    port: e.PORT,
    databaseUrl: e.DATABASE_URL,
    webOrigin: e.WEB_ORIGIN,
    orderExpiryMinutes: e.ORDER_EXPIRY_MINUTES,
    vatRatesBp: e.VAT_RATES ?? DEFAULT_VAT_RATES_BP,
    smtp: { host: e.SMTP_HOST, port: e.SMTP_PORT, from: e.MAIL_FROM },
    devToolsEnabled: e.DEV_TOOLS_ENABLED,
    logLevel: e.LOG_LEVEL,
    providerTimeoutMs: e.PROVIDER_TIMEOUT_MS,
  };
}
