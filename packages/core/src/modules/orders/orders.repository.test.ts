import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { OrderDetailDto } from '@fena/contracts';
import { resetDb, startTestDb } from '../../../test/db.js';
import { createCustomer, createOrderFixture, createProduct } from '../../../test/factories.js';
import type { Db } from '../../db/database.js';
import { recordOrderEvent } from '../events/record-order-event.js';
import { withTransaction } from '../../shared/transaction.js';
import { findCustomerByEmail } from '../customers/customers.repository.js';
import { getOrderRow, loadOrderDetail } from './orders.repository.js';

let db: Db;
let stop: () => Promise<void>;

beforeAll(async () => {
  ({ db, stop } = await startTestDb());
});
afterAll(async () => {
  await stop();
});
beforeEach(async () => {
  await resetDb(db);
});

describe('orders repository', () => {
  it('loads a contract-valid detail with lines, events and allowed actions', async () => {
    const c = await createCustomer(db);
    const p = await createProduct(db, { name: 'Lamp' });
    const order = await createOrderFixture(db, {
      customerId: c.id, lines: [{ productId: p.id, quantity: 2, unitPriceMinor: 1000 }],
      expiresAt: new Date('2030-01-01T00:00:00Z'),
    });
    await withTransaction(db, (trx) => recordOrderEvent(trx, order.id, 'order_created', { totalMinor: 2400 }));

    const dto = await loadOrderDetail(db, { orderId: order.id, customerId: c.id, now: new Date('2029-12-31T23:59:00Z') });
    expect(OrderDetailDto.parse(dto)).toEqual(dto);
    expect(dto).toMatchObject({
      id: order.id, reference: 'FN-000001', totalMinor: 2400, expiresAt: '2030-01-01T00:00:00.000Z', paidAt: null,
      lines: [{ productId: p.id, productName: 'Lamp', quantity: 2, subtotalMinor: 2000, vatMinor: 400 }],
      events: [{ id: '1', type: 'order_created', data: { totalMinor: 2400 } }],
      allowedActions: ['approve_payment', 'decline_payment', 'cancel'],
    });

    const after = await loadOrderDetail(db, { orderId: order.id, now: new Date('2030-01-01T00:00:00Z') });
    expect(after.allowedActions).toEqual([]);
  });

  it('ORDER_NOT_FOUND for another customer, unknown or malformed ids', async () => {
    const owner = await createCustomer(db);
    const other = await createCustomer(db);
    const p = await createProduct(db);
    const order = await createOrderFixture(db, { customerId: owner.id, lines: [{ productId: p.id, quantity: 1, unitPriceMinor: 1 }] });
    const now = new Date();
    for (const input of [
      { orderId: order.id, customerId: other.id, now },
      { orderId: '00000000-0000-4000-8000-000000000000', now },
      { orderId: 'not-a-uuid', now },
    ]) {
      await expect(loadOrderDetail(db, input)).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    }
    expect(await getOrderRow(db, order.id, owner.id)).toMatchObject({ id: order.id });
  });

  it('finds customers by normalized email with their coupons', async () => {
    const c = await createCustomer(db, {
      email: 'alice@example.com', coupons: [{ code: 'TECH15', discount_bp: 1500, category: 'electronics' }],
    });
    expect(await findCustomerByEmail(db, '  Alice@Example.COM ')).toMatchObject({
      id: c.id, email: 'alice@example.com', orderCurrency: 'GBP',
      coupons: [{ code: 'TECH15', expired: false, discountBp: 1500, category: 'electronics' }],
    });
    expect(await findCustomerByEmail(db, 'nobody@example.com')).toBeNull();
  });
});
