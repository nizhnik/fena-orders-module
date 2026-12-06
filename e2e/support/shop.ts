import { expect, type Locator, type Page } from '@playwright/test';

/** Seeded customers (packages/core/src/db/seed/fixtures.json); one per spec keeps specs independent. */
export const CUSTOMERS = {
  alice: 'alice@example.com',
  bram: 'bram@example.com',
  chloe: 'chloe@example.com',
} as const;

/** Async work (payment outcome, emails, refunds) goes through the worker; the UI polls every 2s. */
export const WORKER_TIMEOUT_MS = 20_000;

export async function signIn(page: Page, email: string): Promise<void> {
  await page.goto('/');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/products$/);
}

export async function addToBasket(page: Page, productNames: string[]): Promise<void> {
  for (const name of productNames) {
    await page.getByRole('button', { name: `Add ${name} to basket` }).click();
  }
}

export async function checkoutFromBasket(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Basket', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Checkout' }).click();
  await expect(page).toHaveURL(/\/checkout$/);
}

/** Places the order and returns its reference (FN-…) from the order page heading. */
export async function placeOrder(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/);
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText(/^FN-/);
  return heading.innerText();
}

/** Signs in, buys the given products and lands on the new order's page. */
export async function orderAs(page: Page, email: string, productNames: string[]): Promise<string> {
  await signIn(page, email);
  await addToBasket(page, productNames);
  await checkoutFromBasket(page);
  return placeOrder(page);
}

/** A status badge (StatusBadge renders a Mantine Badge) with exactly this label. */
export function badge(page: Page, label: string): Locator {
  return page.locator('.mantine-Badge-root').getByText(label, { exact: true });
}
