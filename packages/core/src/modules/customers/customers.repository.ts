import type { Currency, DeliveryCountry } from '@fena/contracts';
import type { Db, Trx } from '../../db/database.js';
import type { CustomerRow } from '../../db/types.js';
import type { CustomerCoupon } from '../orders/domain/coupon-eligibility.js';

export interface CustomerWithCoupons {
  id: string;
  name: string;
  email: string;
  deliveryCountry: DeliveryCountry;
  orderCurrency: Currency;
  completedOrdersCount: number;
  abandonedOrdersCount: number;
  coupons: CustomerCoupon[];
}

export const normalizeEmail = (raw: string): string => raw.trim().toLowerCase();

async function withCoupons(db: Db | Trx, row: CustomerRow | undefined): Promise<CustomerWithCoupons | null> {
  if (!row) return null;
  const coupons = await db.selectFrom('customer_coupons')
    .select(['code', 'expired', 'discount_bp', 'category'])
    .where('customer_id', '=', row.id).orderBy('code').execute();
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    deliveryCountry: row.delivery_country,
    orderCurrency: row.order_currency,
    completedOrdersCount: row.completed_orders_count,
    abandonedOrdersCount: row.abandoned_orders_count,
    coupons: coupons.map((c) => ({ code: c.code, expired: c.expired, discountBp: c.discount_bp, category: c.category })),
  };
}

export async function findCustomerByEmail(db: Db | Trx, email: string): Promise<CustomerWithCoupons | null> {
  const row = await db.selectFrom('customers').selectAll()
    .where('email', '=', normalizeEmail(email)).executeTakeFirst();
  return withCoupons(db, row);
}

export async function findCustomerById(db: Db | Trx, id: string): Promise<CustomerWithCoupons | null> {
  const row = await db.selectFrom('customers').selectAll().where('id', '=', id).executeTakeFirst();
  return withCoupons(db, row);
}

/** Counter updates run inside the transition's transaction (see order-transitions.ts). */
export async function incrementCustomerCounter(
  trx: Trx,
  customerId: string,
  counter: 'completed_orders_count' | 'abandoned_orders_count',
): Promise<void> {
  await trx.updateTable('customers')
    .set((eb) => ({ [counter]: eb(counter, '+', 1) }))
    .where('id', '=', customerId)
    .execute();
}
