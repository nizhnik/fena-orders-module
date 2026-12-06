import type { Currency } from '@fena/contracts';
import { Text, type TextProps } from '@mantine/core';
import { formatMoney } from '../lib/format-money';

type MoneyTextProps = TextProps & { amountMinor: number; currency: Currency };

export function MoneyText({ amountMinor, currency, ...textProps }: MoneyTextProps) {
  return (
    <Text component="span" style={{ fontVariantNumeric: 'tabular-nums' }} {...textProps}>
      {formatMoney(amountMinor, currency)}
    </Text>
  );
}
