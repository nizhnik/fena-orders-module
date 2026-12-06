import { expect, test } from '@playwright/test';
import { mailSubjects } from './support/mailpit';
import { addToBasket, badge, checkoutFromBasket, CUSTOMERS, orderAs, placeOrder, signIn, WORKER_TIMEOUT_MS } from './support/shop';

test('checkout with a coupon, a declined then approved payment, and a confirmation email', async ({ page, request }) => {
  await signIn(page, CUSTOMERS.alice);
  await addToBasket(page, ['Mechanical Keyboard', 'Fena Gift Card']);
  await checkoutFromBasket(page);

  await page.getByRole('button', { name: 'Have a coupon?' }).click();
  await page.getByLabel('Coupon code').fill('welcome10');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByRole('button', { name: 'Remove coupon WELCOME10' })).toBeVisible();
  const reference = await placeOrder(page);

  await page.getByRole('button', { name: 'Decline' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Payment declined' })).toBeVisible({ timeout: WORKER_TIMEOUT_MS });
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(badge(page, 'Confirmed')).toBeVisible({ timeout: WORKER_TIMEOUT_MS });
  await expect(badge(page, 'Paid')).toBeVisible();

  await expect(badge(page, 'Email sent')).toBeVisible({ timeout: WORKER_TIMEOUT_MS });
  await expect.poll(() => mailSubjects(request), { timeout: WORKER_TIMEOUT_MS })
    .toContain(`Order ${reference} confirmed`);
});

test('an unpaid order expired from the dev panel is cancelled and can be reordered', async ({ page }) => {
  await orderAs(page, CUSTOMERS.bram, ['Fena Gift Card']);
  await expect(badge(page, 'Awaiting payment')).toBeVisible();

  await page.getByRole('button', { name: 'Dev tools' }).click();
  await page.getByRole('button', { name: 'Expire now' }).click();

  await expect(badge(page, 'Cancelled')).toBeVisible();
  await expect(badge(page, 'Expired')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reorder' })).toBeVisible();
});

test('a paid order can be refunded', async ({ page }) => {
  await orderAs(page, CUSTOMERS.chloe, ['Fena Gift Card']);
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(badge(page, 'Paid')).toBeVisible({ timeout: WORKER_TIMEOUT_MS });

  await page.getByRole('button', { name: 'Request refund' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Request refund' }).click();
  await expect(badge(page, 'Refunded')).toBeVisible({ timeout: WORKER_TIMEOUT_MS });
});
