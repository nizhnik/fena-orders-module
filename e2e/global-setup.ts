import { execFileSync } from 'node:child_process';
import path from 'node:path';

const repoRoot = path.resolve(import.meta.dirname, '..');

/**
 * Makes the checkout spec re-runnable against the same stack (test data only):
 * - coupons are single-use per customer, so forget Alice's WELCOME10 redemptions from earlier runs;
 * - paid and refunded orders keep their stock (refunds don't restock), so top the products the spec buys
 *   back up to their seed stock.
 */
const STATEMENTS = [
  "DELETE FROM coupon_redemptions WHERE customer_id = 'cust_alice' AND code = 'WELCOME10'",
  "UPDATE products SET in_stock = GREATEST(in_stock, 10) WHERE id = 'prod_keyboard'",
  "UPDATE products SET in_stock = GREATEST(in_stock, 50) WHERE id = 'prod_gift_card'",
];

export default function globalSetup(): void {
  const statement = STATEMENTS.join('; ');
  execFileSync('docker', ['compose', 'exec', '-T', 'postgres', 'psql', '-U', 'fena', '-d', 'fena', '-qc', statement], {
    cwd: repoRoot,
    stdio: 'inherit',
  });
}
