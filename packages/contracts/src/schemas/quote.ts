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
    unitPriceMinor: z.number().int(),
    quantity: z.number().int(),
    subtotalMinor: z.number().int(),
    discountMinor: z.number().int(),
    netMinor: z.number().int(),
    vatMinor: z.number().int(),
    totalMinor: z.number().int(),
  })
  .strict();
export type QuoteLineDto = z.infer<typeof QuoteLineDto>;

export const QuoteDto = z
  .object({
    currency: Currency,
    vatRateBp: z.number().int(),
    couponCode: z.string().nullable(),
    couponBp: z.number().int().nullable(),
    lines: z.array(QuoteLineDto),
    subtotalMinor: z.number().int(),
    discountMinor: z.number().int(),
    netMinor: z.number().int(),
    vatMinor: z.number().int(),
    totalMinor: z.number().int(),
  })
  .strict();
export type QuoteDto = z.infer<typeof QuoteDto>;
