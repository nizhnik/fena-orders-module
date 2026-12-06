import { z } from 'zod';
import { Availability, Category, Currency } from '../enums.js';

export const ProductDto = z
  .object({
    id: z.string(),
    name: z.string(),
    shortDescription: z.string(),
    category: Category.nullable(),
    currency: Currency,
    priceMinor: z.number().int().nullable(),
    inStock: z.number().int(),
    availability: Availability,
  })
  .strict();
export type ProductDto = z.infer<typeof ProductDto>;

export const ProductListResponse = z.object({ items: z.array(ProductDto) }).strict();
export type ProductListResponse = z.infer<typeof ProductListResponse>;
