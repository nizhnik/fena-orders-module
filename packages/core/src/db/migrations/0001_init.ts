import { sql, type Kysely } from 'kysely';
import {
  Category, CouponRedemptionStatus, Currency, DeliveryCountry, NotificationStatus, NotificationType,
  OrderStatus, PaymentOutcome, PaymentStatus, RefundStatus,
} from '@fena/contracts';

const list = (values: readonly string[]) => values.map((v) => `'${v}'`).join(', ');
const PAIRS = [
  ['pending', 'awaiting'], ['confirmed', 'paid'], ['confirmed', 'refund_pending'],
  ['confirmed', 'refund_failed'], ['cancelled', 'expired'], ['cancelled', 'cancelled'],
  ['cancelled', 'refund_pending'], ['cancelled', 'refund_failed'], ['cancelled', 'refunded'],
];
const pairs = PAIRS.map(([o, p]) => `(order_status = '${o}' AND payment_status = '${p}')`).join('\n      OR ');

const customers = `
CREATE TABLE customers (
  id text PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL CONSTRAINT customers_email_normalised CHECK (email = lower(btrim(email))),
  delivery_country text NOT NULL CHECK (delivery_country IN (${list(DeliveryCountry.options)})),
  order_currency text NOT NULL CHECK (order_currency IN (${list(Currency.options)})),
  completed_orders_count integer NOT NULL DEFAULT 0 CHECK (completed_orders_count >= 0),
  abandoned_orders_count integer NOT NULL DEFAULT 0 CHECK (abandoned_orders_count >= 0),
  UNIQUE (email)
);
CREATE TABLE customer_coupons (
  customer_id text NOT NULL REFERENCES customers (id),
  code text NOT NULL CONSTRAINT coupon_code_uppercase CHECK (code = upper(code)),
  expired boolean NOT NULL DEFAULT false,
  discount_bp integer NOT NULL CHECK (discount_bp BETWEEN 1 AND 10000),
  category text CHECK (category IN (${list(Category.options)})),
  PRIMARY KEY (customer_id, code)
);
CREATE TABLE products (
  id text PRIMARY KEY,
  name text NOT NULL,
  short_description text NOT NULL,
  in_stock integer NOT NULL,
  allow_selling_when_out_of_stock boolean NOT NULL DEFAULT false,
  category text CHECK (category IN (${list(Category.options)})),
  price_gbp_minor integer CHECK (price_gbp_minor >= 0),
  price_eur_minor integer CHECK (price_eur_minor >= 0)
);
CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  customer_id text NOT NULL REFERENCES customers (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);`;

const orders = `
CREATE SEQUENCE order_reference_seq;
CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE DEFAULT ('FN-' || lpad(nextval('order_reference_seq')::text, 6, '0')),
  customer_id text NOT NULL REFERENCES customers (id),
  customer_email text NOT NULL,
  delivery_country text NOT NULL CHECK (delivery_country IN (${list(DeliveryCountry.options)})),
  currency text NOT NULL CHECK (currency IN (${list(Currency.options)})),
  vat_rate_bp integer NOT NULL CHECK (vat_rate_bp >= 0),
  coupon_code text,
  coupon_bp integer CHECK (coupon_bp BETWEEN 1 AND 10000),
  subtotal_minor integer NOT NULL CHECK (subtotal_minor >= 0),
  discount_minor integer NOT NULL CHECK (discount_minor >= 0),
  net_minor integer NOT NULL CHECK (net_minor >= 0),
  vat_minor integer NOT NULL CHECK (vat_minor >= 0),
  total_minor integer NOT NULL CHECK (total_minor >= 0),
  order_status text NOT NULL CHECK (order_status IN (${list(OrderStatus.options)})),
  payment_status text NOT NULL CHECK (payment_status IN (${list(PaymentStatus.options)})),
  idempotency_key text,
  expires_at timestamptz NOT NULL,
  paid_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT orders_net_consistent CHECK (net_minor = subtotal_minor - discount_minor),
  CONSTRAINT orders_total_consistent CHECK (total_minor = net_minor + vat_minor),
  CONSTRAINT order_payment_status_pair CHECK (
      ${pairs}),
  UNIQUE (customer_id, idempotency_key)
);
ALTER SEQUENCE order_reference_seq OWNED BY orders.reference;
CREATE INDEX orders_customer_listing_idx ON orders (customer_id, created_at DESC, id DESC);
CREATE INDEX orders_awaiting_expiry_idx ON orders (expires_at) WHERE payment_status = 'awaiting';
CREATE TABLE order_lines (
  order_id uuid NOT NULL REFERENCES orders (id),
  product_id text NOT NULL REFERENCES products (id),
  product_name text NOT NULL,
  category text,
  unit_price_minor integer NOT NULL CHECK (unit_price_minor >= 0),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 100),
  subtotal_minor integer NOT NULL CHECK (subtotal_minor >= 0),
  discount_minor integer NOT NULL CHECK (discount_minor >= 0),
  net_minor integer NOT NULL CHECK (net_minor >= 0),
  vat_minor integer NOT NULL CHECK (vat_minor >= 0),
  total_minor integer NOT NULL CHECK (total_minor >= 0),
  PRIMARY KEY (order_id, product_id),
  CONSTRAINT order_lines_net_consistent CHECK (net_minor = subtotal_minor - discount_minor),
  CONSTRAINT order_lines_total_consistent CHECK (total_minor = net_minor + vat_minor)
);`;

const satellites = `
CREATE TABLE coupon_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id text NOT NULL,
  code text NOT NULL,
  order_id uuid REFERENCES orders (id),
  status text NOT NULL CHECK (status IN (${list(CouponRedemptionStatus.options)})),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (customer_id, code) REFERENCES customer_coupons (customer_id, code)
);
CREATE UNIQUE INDEX coupon_redemptions_active_uq ON coupon_redemptions (customer_id, code)
  WHERE status IN ('reserved', 'redeemed');
CREATE TABLE payment_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders (id),
  outcome text NOT NULL CHECK (outcome IN (${list(PaymentOutcome.options)})),
  decline_reason text,
  amount_minor integer NOT NULL CHECK (amount_minor >= 0),
  late boolean NOT NULL DEFAULT false,
  provider_reference text,
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, idempotency_key)
);
CREATE TABLE refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders (id),
  amount_minor integer NOT NULL CHECK (amount_minor >= 0),
  status text NOT NULL CHECK (status IN (${list(RefundStatus.options)})),
  attempts integer NOT NULL DEFAULT 0,
  failure_reason text,
  provider_reference text,
  requested_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE UNIQUE INDEX refunds_one_active_per_order_uq ON refunds (order_id) WHERE status <> 'failed';
CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders (id),
  type text NOT NULL CHECK (type IN (${list(NotificationType.options)})),
  status text NOT NULL CHECK (status IN (${list(NotificationStatus.options)})),
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, type)
);`;

const misc = `
CREATE TABLE order_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES orders (id),
  type text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_events_order_idx ON order_events (order_id, id);
CREATE FUNCTION order_events_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'order_events is append-only'; END $$;
CREATE TRIGGER order_events_no_update_delete BEFORE UPDATE OR DELETE ON order_events
  FOR EACH ROW EXECUTE FUNCTION order_events_append_only();
CREATE TABLE idempotency_keys (
  scope text NOT NULL,
  key text NOT NULL,
  request_hash text NOT NULL,
  response_status integer,
  response_body jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, key)
);
CREATE TABLE dev_settings (
  id integer PRIMARY KEY CHECK (id = 1),
  email_failure_rate numeric NOT NULL DEFAULT 0 CHECK (email_failure_rate BETWEEN 0 AND 1),
  refund_failure_rate numeric NOT NULL DEFAULT 0 CHECK (refund_failure_rate BETWEEN 0 AND 1)
);
INSERT INTO dev_settings (id, email_failure_rate, refund_failure_rate) VALUES (1, 0, 0);`;

export async function up(db: Kysely<unknown>): Promise<void> {
  for (const ddl of [customers, orders, satellites, misc]) await sql.raw(ddl).execute(db);
}
