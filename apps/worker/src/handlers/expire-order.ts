import { expireOrder, type Deps, type JobPayloads } from '@fena/core';

export async function handleExpireOrder(deps: Deps, data: JobPayloads['order.expire']): Promise<void> {
  const result = await expireOrder(deps, { orderId: data.orderId });
  deps.logger.info({ orderId: data.orderId, requestId: data.requestId, result }, 'order.expire handled');
}
