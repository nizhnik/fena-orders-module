import { sweepExpiredOrders, type Deps } from '@fena/core';

export async function handleSweepExpiredOrders(deps: Deps): Promise<void> {
  const expired = await sweepExpiredOrders(deps);
  if (expired > 0) deps.logger.info({ expired }, 'sweeper expired orders');
}
