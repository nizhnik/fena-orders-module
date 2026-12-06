import { z } from 'zod';
import { Category, Currency } from '../enums.js';

export const LineInput = z
  .object({ productId: z.string(), quantity: z.number().int().min(1).max(100) })
  .strict();
export type LineInput = z.infer<typeof LineInput>;

export const QuoteRequest = z
  .object({
    lines: z.array(LineInput).min(1).max(50),
    couponCode: z.string().max(50).optional(),
  })
  .strict();
export type QuoteRequest = z.infer<typeof QuoteRequest>;

export const QuoteLineDto = z
  .object({
    productId: z.string(),
    productName: z.string(),
    category: Category.nullable(),
    unitPriceMinor: z.number(),
    quantity: z.number(),
    subtotalMinor: z.number(),
    discountMinor: z.number(),
    netMinor: z.number(),
    vatMinor: z.number(),
    totalMinor: z.number(),
  })
  .strict();
export type QuoteLineDto = z.infer<typeof QuoteLineDto>;

export const QuoteDto = z
  .object({
    currency: Currency,
    vatRateBp: z.number(),
    couponCode: z.string().nullable(),
    couponBp: z.number().nullable(),
    lines: z.array(QuoteLineDto),
    subtotalMinor: z.number(),
    discountMinor: z.number(),
    netMinor: z.number(),
    vatMinor: z.number(),
    totalMinor: z.number(),
  })
  .strict();
export type QuoteDto = z.infer<typeof QuoteDto>;
