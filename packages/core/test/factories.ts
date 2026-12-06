import { randomUUID } from 'node:crypto';
import type { Currency, OrderStatus, PaymentStatus } from '@fena/contracts';
import { applyBp } from '../src/shared/money.js';
import type { Db } from '../src/db/database.js';
import type {
  CustomerRow, NewCoupon, NewCustomer, NewProduct, OrderRow, ProductRow,
} from '../src/db/types.js';

const shortId = () => randomUUID().slice(0, 8);
const VAT_RATE_BP = 2000;
/** Payment statuses that imply the money arrived, so the fixture sets `paid_at`. */
const PAID_PAYMENT_STATUSES: PaymentStatus[] = ['paid', 'refund_pending', 'refund_failed', 'refunded'];

export async function createCustomer(
  db: Db,
  overrides: Partial<NewCustomer> & { coupons?: Omit<NewCoupon, 'customer_id'>[] } = {},
): Promise<CustomerRow> {
  const { coupons = [], ...rest } = overrides;
  const id = rest.id ?? `cust_${shortId()}`;
  const row = await db.insertInto('customers').values({
    id,
    name: 'Test Customer',
    email: `${id}@example.com`,
    delivery_country: 'GB',
    order_currency: 'GBP',
    ...rest,
  }).returningAll().executeTakeFirstOrThrow();
  if (coupons.length > 0) {
    await db.insertInto('customer_coupons').values(coupons.map((c) => ({ ...c, customer_id: id }))).execute();
  }
  return row;
}

export async function createProduct(db: Db, overrides: Partial<NewProduct> = {}): Promise<ProductRow> {
  const id = overrides.id ?? `prod_${shortId()}`;
  return db.insertInto('products').values({
    id,
    name: `Product ${id}`,
    short_description: 'A test product',
    in_stock: 10,
    category: null,
    price_gbp_minor: 1000,
    price_eur_minor: 1200,
    ...overrides,
  }).returningAll().executeTakeFirstOrThrow();
}

interface OrderFixtureInput {
  customerId: string;
  lines: { productId: string; quantity: number; unitPriceMinor: number }[];
  orderStatus?: OrderStatus;
  paymentStatus?: PaymentStatus;
  expiresAt?: Date;
  currency?: Currency;
}

/** Inserts a consistent order + lines directly (GB VAT 2000 bp, no coupon). */
export async function createOrderFixture(db: Db, input: OrderFixtureInput): Promise<OrderRow> {
  const orderStatus = input.orderStatus ?? 'pending';
  const paymentStatus = input.paymentStatus ?? 'awaiting';
  const customer = await db.selectFrom('customers').selectAll().where('id', '=', input.customerId).executeTakeFirstOrThrow();
  const products = await db.selectFrom('products').selectAll()
    .where('id', 'in', input.lines.map((l) => l.productId)).execute();
  const lines = input.lines.map((l) => {
    const subtotal = l.unitPriceMinor * l.quantity;
    const vat = applyBp(subtotal, VAT_RATE_BP);
    const product = products.find((p) => p.id === l.productId);
    return {
      product_id: l.productId, product_name: product?.name ?? l.productId, category: product?.category ?? null,
      unit_price_minor: l.unitPriceMinor, quantity: l.quantity, subtotal_minor: subtotal,
      discount_minor: 0, net_minor: subtotal, vat_minor: vat, total_minor: subtotal + vat,
    };
  });
  const sum = (key: 'subtotal_minor' | 'vat_minor' | 'total_minor') => lines.reduce((acc, l) => acc + l[key], 0);
  const now = new Date();
  const order = await db.insertInto('orders').values({
    customer_id: customer.id,
    customer_email: customer.email,
    delivery_country: 'GB',
    currency: input.currency ?? customer.order_currency,
    vat_rate_bp: VAT_RATE_BP,
    subtotal_minor: sum('subtotal_minor'), discount_minor: 0, net_minor: sum('subtotal_minor'),
    vat_minor: sum('vat_minor'), total_minor: sum('total_minor'),
    order_status: orderStatus,
    payment_status: paymentStatus,
    expires_at: input.expiresAt ?? new Date(now.getTime() + 10 * 60_000),
    paid_at: PAID_PAYMENT_STATUSES.includes(paymentStatus) ? now : null,
    cancelled_at: orderStatus === 'cancelled' ? now : null,
  }).returningAll().executeTakeFirstOrThrow();
  await db.insertInto('order_lines').values(lines.map((l) => ({ ...l, order_id: order.id }))).execute();
  return order;
}
