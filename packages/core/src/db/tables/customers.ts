import type { Generated } from 'kysely';
import type { Category, Currency, DeliveryCountry } from '@fena/contracts';
import type { CreatedAt, Ts } from './columns.js';

// Customers, their coupons and sessions; the product catalogue.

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

export interface SessionsTable {
  token_hash: string;
  customer_id: string;
  created_at: CreatedAt;
  expires_at: Ts;
}
