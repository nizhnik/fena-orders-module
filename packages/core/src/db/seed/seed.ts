import { z } from 'zod';
import { Category, Currency, DeliveryCountry } from '@fena/contracts';
import { percentToBp } from '../../shared/money.js';
import type { Db } from '../database.js';
import rawFixtures from './fixtures.json' with { type: 'json' };

const SeedFixturesSchema = z.object({
  customers: z.array(z.object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    deliveryCountry: DeliveryCountry,
    orderCurrency: Currency,
    completedOrdersCount: z.number().int(),
    abandonedOrdersCount: z.number().int(),
    coupons: z.array(z.object({
      code: z.string(),
      expired: z.boolean(),
      discountPercentage: z.number(),
      category: Category.nullable(),
    })),
  })),
  products: z.array(z.object({
    id: z.string(),
    name: z.string(),
    shortDescription: z.string(),
    inStock: z.number().int(),
    allowSellingWhenOutOfStock: z.boolean(),
    category: Category.nullable(),
    priceList: z.object({ gbpMinor: z.number().int().optional(), eurMinor: z.number().int().optional() }),
  })),
});
export type SeedFixtures = z.infer<typeof SeedFixturesSchema>;

export const defaultFixtures: SeedFixtures = SeedFixturesSchema.parse(rawFixtures);

/**
 * Idempotent and non-destructive: customers and products are inserted once (by id) and never overwritten,
 * so live stock and order counters survive every `compose up`; coupons upsert by (customer, code).
 */
export async function seed(db: Db, fixtures: SeedFixtures = defaultFixtures): Promise<void> {
  await db.transaction().execute(async (trx) => {
    for (const c of fixtures.customers) {
      const row = {
        name: c.name,
        email: c.email.trim().toLowerCase(),
        delivery_country: c.deliveryCountry,
        order_currency: c.orderCurrency,
        completed_orders_count: c.completedOrdersCount,
        abandoned_orders_count: c.abandonedOrdersCount,
      };
      await trx.insertInto('customers').values({ id: c.id, ...row })
        .onConflict((oc) => oc.column('id').doNothing()).execute();
      for (const k of c.coupons) {
        const coupon = { expired: k.expired, discount_bp: percentToBp(k.discountPercentage), category: k.category };
        await trx.insertInto('customer_coupons')
          .values({ customer_id: c.id, code: k.code.trim().toUpperCase(), ...coupon })
          .onConflict((oc) => oc.columns(['customer_id', 'code']).doUpdateSet(coupon)).execute();
      }
    }
    for (const p of fixtures.products) {
      const row = {
        name: p.name,
        short_description: p.shortDescription,
        in_stock: p.inStock,
        allow_selling_when_out_of_stock: p.allowSellingWhenOutOfStock,
        category: p.category,
        price_gbp_minor: p.priceList.gbpMinor ?? null,
        price_eur_minor: p.priceList.eurMinor ?? null,
      };
      await trx.insertInto('products').values({ id: p.id, ...row })
        .onConflict((oc) => oc.column('id').doNothing()).execute();
    }
  });
}
