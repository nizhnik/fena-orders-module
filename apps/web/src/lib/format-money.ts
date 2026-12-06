import type { Currency } from '@fena/contracts';

const LOCALE: Record<Currency, string> = { GBP: 'en-GB', EUR: 'en-IE' };

/** Display only: formats integer minor units (pence/cents). Never feed the result back into calculations. */
export function formatMoney(amountMinor: number, currency: Currency): string {
  return new Intl.NumberFormat(LOCALE[currency], { style: 'currency', currency }).format(amountMinor / 100);
}
