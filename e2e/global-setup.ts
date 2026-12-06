import { execFileSync } from 'node:child_process';
import path from 'node:path';

const repoRoot = path.resolve(import.meta.dirname, '..');

/**
 * Coupons are single-use per customer, so a previous run's paid order keeps Alice's WELCOME10 redeemed.
 * Forget those redemptions (test data only) so the checkout spec can be re-run against the same stack.
 */
export default function globalSetup(): void {
  const statement = "DELETE FROM coupon_redemptions WHERE customer_id = 'cust_alice' AND code = 'WELCOME10'";
  execFileSync('docker', ['compose', 'exec', '-T', 'postgres', 'psql', '-U', 'fena', '-d', 'fena', '-qc', statement], {
    cwd: repoRoot,
    stdio: 'inherit',
  });
}
