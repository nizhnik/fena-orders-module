import { failRefund, type Deps, type JobPayloads } from '@fena/core';

export async function handleRefundDlq(deps: Deps, data: JobPayloads['refund.process.dlq'], error: string): Promise<void> {
  await failRefund(deps, { refundId: data.refundId, error });
  deps.logger.error({ refundId: data.refundId, requestId: data.requestId, error }, 'refund retries exhausted');
}
