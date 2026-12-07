import type { Generated } from 'kysely';
import type {
  Category, CouponRedemptionStatus, Currency, DeliveryCountry, OrderStatus, PaymentOutcome, PaymentStatus,
} from '@fena/contracts';
import type { CreatedAt, Ts } from './columns.js';

// Orders, their lines, coupon redemptions and payment attempts.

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
