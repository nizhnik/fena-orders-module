import type { ColumnType, Generated, Insertable, Selectable, Updateable } from 'kysely';
import type {
  Category, CouponRedemptionStatus, Currency, DeliveryCountry, NotificationStatus, NotificationType,
  OrderStatus, PaymentOutcome, PaymentStatus, RefundStatus,
} from '@fena/contracts';

type Ts = ColumnType<Date, Date | string | undefined, Date | string>;
type CreatedAt = ColumnType<Date, Date | string | undefined, never>;
/** numeric / bigint columns come back from pg as strings. */
type PgNumeric = ColumnType<string, number | string, number | string>;

export interface CustomersTable {
  id: string;
  name: string;
  email: string;
  delivery_country: DeliveryCountry;
  order_currency: Currency;
  completed_orders_count: Generated<number>;
  abandoned_orders_count: Generated<number>;
}

export interface CustomerCouponsTable {
  customer_id: string;
  code: string;
  expired: Generated<boolean>;
  discount_bp: number;
  category: Category | null;
}

export interface ProductsTable {
  id: string;
  name: string;
  short_description: string;
  in_stock: number;
  allow_selling_when_out_of_stock: Generated<boolean>;
  category: Category | null;
  price_gbp_minor: number | null;
  price_eur_minor: number | null;
}

export interface OrdersTable {
  id: Generated<string>;
  reference: Generated<string>;
  customer_id: string;
  customer_email: string;
  delivery_country: DeliveryCountry;
  currency: Currency;
  vat_rate_bp: number;
  coupon_code: string | null;
  coupon_bp: number | null;
  subtotal_minor: number;
  discount_minor: number;
  net_minor: number;
  vat_minor: number;
  total_minor: number;
  order_status: OrderStatus;
  payment_status: PaymentStatus;
  idempotency_key: string | null;
  expires_at: Ts;
  paid_at: Ts | null;
  cancelled_at: Ts | null;
  created_at: CreatedAt;
  updated_at: Ts;
  request_hash: Generated<string | null>;
}

export interface OrderLinesTable {
  order_id: string;
  product_id: string;
  product_name: string;
  category: Category | null;
  unit_price_minor: number;
  quantity: number;
  subtotal_minor: number;
  discount_minor: number;
  net_minor: number;
  vat_minor: number;
  total_minor: number;
}

export interface CouponRedemptionsTable {
  id: Generated<string>;
  customer_id: string;
  code: string;
  order_id: string | null;
  status: CouponRedemptionStatus;
  created_at: CreatedAt;
  updated_at: Ts;
}

export interface PaymentAttemptsTable {
  id: Generated<string>;
  order_id: string;
  outcome: PaymentOutcome;
  decline_reason: string | null;
  amount_minor: number;
  late: Generated<boolean>;
  provider_reference: string | null;
  idempotency_key: string | null;
  created_at: CreatedAt;
}

export interface RefundsTable {
  id: Generated<string>;
  order_id: string;
  amount_minor: number;
  status: RefundStatus;
  attempts: Generated<number>;
  failure_reason: string | null;
  provider_reference: string | null;
  requested_at: CreatedAt;
  completed_at: Ts | null;
  updated_at: Ts;
}

export interface NotificationsTable {
  id: Generated<string>;
  order_id: string;
  type: NotificationType;
  status: NotificationStatus;
  attempts: Generated<number>;
  last_error: string | null;
  sent_at: Ts | null;
  created_at: CreatedAt;
  updated_at: Ts;
}

export interface OrderEventsTable {
  id: Generated<string>;
  order_id: string;
  type: string;
  data: ColumnType<unknown, unknown, never>;
  created_at: CreatedAt;
}

export interface IdempotencyKeysTable {
  scope: string;
  key: string;
  request_hash: string;
  response_status: number | null;
  response_body: ColumnType<unknown, unknown, unknown>;
  created_at: CreatedAt;
}

export interface SessionsTable {
  token_hash: string;
  customer_id: string;
  created_at: CreatedAt;
  expires_at: Ts;
}

export interface DevSettingsTable {
  id: number;
  email_failure_rate: PgNumeric;
  refund_failure_rate: PgNumeric;
}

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
