import { z } from 'zod';
import { Category, Currency, DeliveryCountry } from '../enums.js';

export const SessionRequest = z.object({ email: z.string().max(254) }).strict();
export type SessionRequest = z.infer<typeof SessionRequest>;

export const CouponDto = z
  .object({
    code: z.string(),
    expired: z.boolean(),
    discountBp: z.number().int(),
    category: Category.nullable(),
    available: z.boolean(),
  })
  .strict();
export type CouponDto = z.infer<typeof CouponDto>;

export const CustomerDto = z
  .object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    deliveryCountry: DeliveryCountry,
    orderCurrency: Currency,
    vatRateBp: z.number().int(),
    coupons: z.array(CouponDto),
  })
  .strict();
export type CustomerDto = z.infer<typeof CustomerDto>;

export const SessionResponse = z.object({ token: z.string(), customer: CustomerDto }).strict();
export type SessionResponse = z.infer<typeof SessionResponse>;
