import { z } from 'zod';

/** Dev panel failure injection: probabilities 0..1 (not money). */
const FailureRate = z.number().min(0).max(1);

export const DevSettingsDto = z
  .object({ emailFailureRate: FailureRate, refundFailureRate: FailureRate })
  .strict();
export type DevSettingsDto = z.infer<typeof DevSettingsDto>;

export const UpdateDevSettingsRequest = DevSettingsDto.partial().strict();
export type UpdateDevSettingsRequest = z.infer<typeof UpdateDevSettingsRequest>;
