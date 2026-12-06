import { findCustomerById, type CustomerWithCoupons } from '../customers/customers.repository.js';
import { DomainError } from '../../shared/errors.js';
import type { Deps } from '../../shared/deps.js';
import { findActiveSessionCustomerId, hashToken } from './sessions.repository.js';

export async function resolveSession(deps: Deps, token: string): Promise<CustomerWithCoupons> {
  const customerId = await findActiveSessionCustomerId(deps.db, hashToken(token));
  const customer = customerId ? await findCustomerById(deps.db, customerId) : null;
  if (!customer) throw new DomainError('UNAUTHENTICATED', 'Missing, invalid or expired session');
  return customer;
}
