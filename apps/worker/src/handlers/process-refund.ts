import { processRefund, type Deps, type JobPayloads } from '@fena/core';

/** A throw is intentional: pg-boss retries, and the DLQ handler finalises after the last retry. */
export async function handleProcessRefund(deps: Deps, data: JobPayloads['refund.process']): Promise<void> {
  const result = await processRefund(deps, { refundId: data.refundId });
  deps.logger.info({ refundId: data.refundId, requestId: data.requestId, result }, 'refund.process handled');
}
