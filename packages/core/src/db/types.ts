import type { Insertable, Selectable, Updateable } from 'kysely';
import type {
  CouponRedemptionsTable, OrderLinesTable, OrdersTable, PaymentAttemptsTable,
} from './tables/orders.js';
import type { CustomerCouponsTable, CustomersTable, ProductsTable, SessionsTable } from './tables/customers.js';
import type { NotificationsTable, OrderEventsTable, RefundsTable } from './tables/aftercare.js';
import type { DevSettingsTable, IdempotencyKeysTable } from './tables/platform.js';

/** Hand-written Kysely schema; the table interfaces live in `./tables/*` by module. */
export type * from './tables/customers.js';
export type * from './tables/orders.js';
export type * from './tables/aftercare.js';
export type * from './tables/platform.js';

export interface Database {
  customers: CustomersTable;
  customer_coupons: CustomerCouponsTable;
  products: ProductsTable;
  orders: OrdersTable;
  order_lines: OrderLinesTable;
  coupon_redemptions: CouponRedemptionsTable;
  payment_attempts: PaymentAttemptsTable;
  refunds: RefundsTable;
  notifications: NotificationsTable;
  order_events: OrderEventsTable;
  idempotency_keys: IdempotencyKeysTable;
  sessions: SessionsTable;
  dev_settings: DevSettingsTable;
}

export type CustomerRow = Selectable<CustomersTable>;
export type NewCustomer = Insertable<CustomersTable>;
export type NewCoupon = Insertable<CustomerCouponsTable>;
export type ProductRow = Selectable<ProductsTable>;
export type NewProduct = Insertable<ProductsTable>;
export type OrderRow = Selectable<OrdersTable>;
export type OrderLineRow = Selectable<OrderLinesTable>;
export type OrderUpdate = Updateable<OrdersTable>;
export type RefundRow = Selectable<RefundsTable>;
