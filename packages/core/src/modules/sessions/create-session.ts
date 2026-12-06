import { randomBytes } from 'node:crypto';
import type { CouponDto, CustomerDto, DeliveryCountry, SessionResponse } from '@fena/contracts';
import { activeRedemptionCodes } from '../coupons/redemptions.js';
import { findCustomerByEmail, type CustomerWithCoupons } from '../customers/customers.repository.js';
import { DomainError } from '../../shared/errors.js';
import type { Deps } from '../../shared/deps.js';
import { hashToken, insertSession } from './sessions.repository.js';

export function toCustomerDto(
  customer: CustomerWithCoupons,
  activeCodes: string[],
  vatRatesBp: Record<DeliveryCountry, number>,
): CustomerDto {
  const coupons: CouponDto[] = customer.coupons.map((c) => ({
    code: c.code,
    expired: c.expired,
    discountBp: c.discountBp,
    category: c.category,
    available: !c.expired && !activeCodes.includes(c.code),
  }));
  return {
    id: customer.id,
    name: customer.name,
    email: customer.email,
    deliveryCountry: customer.deliveryCountry,
    orderCurrency: customer.orderCurrency,
    vatRateBp: vatRatesBp[customer.deliveryCountry],
    coupons,
  };
}

/** Auth stub (spec §10.1): any known email gets a 24h bearer token; only its hash is stored. */
export async function createSession(deps: Deps, input: { email: string }): Promise<SessionResponse> {
  const customer = await findCustomerByEmail(deps.db, input.email);
  if (!customer) throw new DomainError('CUSTOMER_NOT_FOUND', 'No customer with that email');
  const token = randomBytes(32).toString('base64url');
  await insertSession(deps.db, { tokenHash: hashToken(token), customerId: customer.id });
  const activeCodes = await activeRedemptionCodes(deps.db, customer.id);
  return { token, customer: toCustomerDto(customer, activeCodes, deps.config.vatRatesBp) };
}
