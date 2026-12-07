import type { PgBoss } from 'pg-boss';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDb, startTestDb, type TestDb } from '../../../../test/db.js';
import { createTestDeps } from '../../../../test/deps.js';
import { createCustomer, createOrderFixture, createProduct } from '../../../../test/factories.js';
import type { Deps } from '../../../shared/deps.js';
import type { MailMessage } from '../mailer.js';
import { withTransaction } from '../../../shared/transaction.js';
import { enqueueNotification } from './enqueue-notification.js';
import { failNotification } from './fail-notification.js';
import { resendNotification } from './resend-notification.js';
import { sendNotification } from './send-notification.js';

let testDb: TestDb;
let deps: Deps & { boss: PgBoss };
const sent: MailMessage[] = [];
let mailFails = false;
let mailError = 'boom';

beforeAll(async () => {
  testDb = await startTestDb();
  deps = await createTestDeps(testDb.db, testDb.url, {
    mailer: {
      send: async (m) => {
        if (mailFails) throw new Error(mailError);
        sent.push(m);
      },
    },
  });
});
afterAll(async () => {
  await deps.boss.stop();
  await testDb.stop();
});
beforeEach(async () => {
  await resetDb(testDb.db);
  await sql`DELETE FROM pgboss.job`.execute(testDb.db);
  sent.length = 0;
  mailFails = false;
  mailError = 'boom';
});

async function setup() {
  const customer = await createCustomer(testDb.db, { name: 'Ann' });
  const product = await createProduct(testDb.db);
  const order = await createOrderFixture(testDb.db, {
    customerId: customer.id, orderStatus: 'confirmed', paymentStatus: 'paid',
    lines: [{ productId: product.id, quantity: 2, unitPriceMinor: 1000 }],
  });
  await withTransaction(testDb.db, (trx) =>
    enqueueNotification(trx, deps.queue, { orderId: order.id, type: 'order_confirmation' }));
  const notification = await testDb.db.selectFrom('notifications').selectAll()
    .where('order_id', '=', order.id).executeTakeFirstOrThrow();
  return { customer, order, notification };
}

const jobCount = async (name: string) =>
  Number((await sql<{ n: string }>`SELECT count(*) AS n FROM pgboss.job WHERE name = ${name}`.execute(testDb.db)).rows[0]?.n);
const eventTypes = async (orderId: string) =>
  (await testDb.db.selectFrom('order_events').select('type').where('order_id', '=', orderId).orderBy('id').execute())
    .map((e) => e.type);
const row = (id: string) => testDb.db.selectFrom('notifications').selectAll().where('id', '=', id).executeTakeFirstOrThrow();

describe('enqueueNotification', () => {
  it('inserts a queued row, an event and a job; a second call is a no-op', async () => {
    const { order, notification } = await setup();
    expect(notification.status).toBe('queued');
    expect(await eventTypes(order.id)).toEqual(['notification_queued']);
    expect(await jobCount('notification.send')).toBe(1);
    await withTransaction(testDb.db, (trx) =>
      enqueueNotification(trx, deps.queue, { orderId: order.id, type: 'order_confirmation' }));
    expect(await testDb.db.selectFrom('notifications').selectAll().execute()).toHaveLength(1);
    expect(await eventTypes(order.id)).toEqual(['notification_queued']);
  });
});

describe('sendNotification', () => {
  it('sends once, marks sent, records the event; second call is skipped', async () => {
    const { order, notification } = await setup();
    expect(await sendNotification(deps, { notificationId: notification.id })).toBe('sent');
    const after = await row(notification.id);
    expect(after).toMatchObject({ status: 'sent', attempts: 1, last_error: null });
    expect(after.sent_at).not.toBeNull();
    expect(sent[0]).toMatchObject({ messageId: `<${notification.id}@orders.local>`, subject: expect.stringContaining('confirmed') });
    expect(await eventTypes(order.id)).toContain('notification_sent');
    expect(await sendNotification(deps, { notificationId: notification.id })).toBe('skipped');
    expect(sent).toHaveLength(1);
  });

  it('on mailer error keeps status queued, stores last_error and rethrows', async () => {
    const { notification } = await setup();
    mailFails = true;
    await expect(sendNotification(deps, { notificationId: notification.id })).rejects.toThrow('boom');
    expect(await row(notification.id)).toMatchObject({ status: 'queued', attempts: 1, last_error: 'boom' });
  });

  it('does not hold a transaction while sending', async () => {
    const { notification } = await setup();
    const spy = vi.fn(async () => {
      const { rows } = await sql<{ n: string }>`
        SELECT count(*) AS n FROM pg_stat_activity WHERE state = 'idle in transaction'`.execute(testDb.db);
      expect(Number(rows[0]?.n)).toBe(0);
    });
    await sendNotification({ ...deps, mailer: { send: spy } }, { notificationId: notification.id });
    expect(spy).toHaveBeenCalledOnce();
  });
});

describe('email addresses in error text (M5)', () => {
  it('are masked in last_error, in the DLQ result and in the order detail returned to the customer', async () => {
    const { customer, order, notification } = await setup();
    mailFails = true;
    mailError = `550 5.1.1 <${customer.email}>: Recipient address rejected`;
    await expect(sendNotification(deps, { notificationId: notification.id })).rejects.toThrow();
    const row = await testDb.db.selectFrom('notifications').selectAll().where('id', '=', notification.id).executeTakeFirstOrThrow();
    expect(row.last_error).toBe('550 5.1.1 <[email]>: Recipient address rejected');

    await failNotification(deps, { notificationId: notification.id, error: `gave up on ${customer.email}` });
    const detail = await resendNotification(deps, { customerId: customer.id, orderId: order.id, notificationId: notification.id })
      .catch(() => null);
    expect(detail).not.toBeNull();
    expect(JSON.stringify(detail)).not.toContain(customer.email);
  });
});

describe('failNotification and resendNotification', () => {
  it('DLQ handler marks failed with an event; resend requeues with a new job', async () => {
    const { customer, order, notification } = await setup();
    await failNotification(deps, { notificationId: notification.id, error: 'gave up' });
    expect(await row(notification.id)).toMatchObject({ status: 'failed', last_error: 'gave up' });
    expect(await eventTypes(order.id)).toContain('notification_failed');
    await sql`DELETE FROM pgboss.job WHERE name = 'notification.send'`.execute(testDb.db);

    const detail = await resendNotification(deps, {
      customerId: customer.id, orderId: order.id, notificationId: notification.id, requestId: 'req-resend',
    });
    expect(detail.notifications[0]?.status).toBe('queued');
    expect(await eventTypes(order.id)).toContain('notification_resent');
    expect(await jobCount('notification.send')).toBe(1);
    const { rows } = await sql<{ request_id: string }>`
      SELECT data->>'requestId' AS request_id FROM pgboss.job WHERE name = 'notification.send'`.execute(testDb.db);
    expect(rows[0]?.request_id).toBe('req-resend');
  });

  it('DLQ redelivery is a no-op: one notification_failed event, first error kept', async () => {
    const { order, notification } = await setup();
    await failNotification(deps, { notificationId: notification.id, error: 'gave up' });
    await failNotification(deps, { notificationId: notification.id, error: 'again' });
    expect(await row(notification.id)).toMatchObject({ status: 'failed', last_error: 'gave up' });
    expect((await eventTypes(order.id)).filter((t) => t === 'notification_failed')).toHaveLength(1);
  });

  it('DLQ handler never flips a sent notification', async () => {
    const { order, notification } = await setup();
    await sendNotification(deps, { notificationId: notification.id });
    await failNotification(deps, { notificationId: notification.id, error: 'late' });
    expect((await row(notification.id)).status).toBe('sent');
    expect(await eventTypes(order.id)).not.toContain('notification_failed');
  });
  it('rejects resend unless failed, and scopes to customer and order', async () => {
    const { customer, order, notification } = await setup();
    await sendNotification(deps, { notificationId: notification.id });
    const input = { customerId: customer.id, orderId: order.id, notificationId: notification.id };
    await expect(resendNotification(deps, input)).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    await expect(resendNotification(deps, { ...input, customerId: 'someone-else' }))
      .rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    await expect(resendNotification(deps, { ...input, notificationId: '00000000-0000-4000-8000-000000000000' }))
      .rejects.toMatchObject({ code: 'NOTIFICATION_NOT_FOUND' });
  });
});
