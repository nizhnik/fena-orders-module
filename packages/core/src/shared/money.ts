function assertNonNegativeSafeInt(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative safe integer, got ${value}`);
  }
}

/** Integer division rounded half-up. Non-negative safe integers only. */
export function roundHalfUp(numerator: number, denominator: number): number {
  assertNonNegativeSafeInt(numerator, 'numerator');
  assertNonNegativeSafeInt(denominator, 'denominator');
  if (denominator === 0) throw new RangeError('denominator must be positive');
  if (!Number.isSafeInteger(numerator * 2 + denominator)) {
    throw new RangeError('numerator too large for safe rounding');
  }
  return Math.floor((2 * numerator + denominator) / (2 * denominator));
}

export function applyBp(amountMinor: number, bp: number): number {
  return roundHalfUp(amountMinor * bp, 10_000);
}

export function percentToBp(percent: number): number {
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
    throw new RangeError(`percent must be between 0 and 100, got ${percent}`);
  }
  // toPrecision strips binary float noise (0.145 * 100 = 14.499999999999998) before rounding half-up
  return Math.floor(Number((percent * 100).toPrecision(12)) + 0.5);
}
