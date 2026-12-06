import type { Db, Trx } from '../../db/database.js';

export interface DevSettings { emailFailureRate: number; refundFailureRate: number }

export async function getDevSettings(db: Db | Trx): Promise<DevSettings> {
  const row = await db.selectFrom('dev_settings').selectAll().executeTakeFirstOrThrow();
  return { emailFailureRate: Number(row.email_failure_rate), refundFailureRate: Number(row.refund_failure_rate) };
}

export async function updateDevSettings(db: Db | Trx, patch: Partial<DevSettings>): Promise<void> {
  const set = {
    ...(patch.emailFailureRate !== undefined && { email_failure_rate: patch.emailFailureRate }),
    ...(patch.refundFailureRate !== undefined && { refund_failure_rate: patch.refundFailureRate }),
  };
  if (Object.keys(set).length === 0) return;
  await db.updateTable('dev_settings').set(set).execute();
}
