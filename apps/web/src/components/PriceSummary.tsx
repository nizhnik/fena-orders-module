import type { Currency } from '@fena/contracts';
import { Divider, Group, Stack, Text } from '@mantine/core';
import { MoneyText } from './MoneyText';

export type PriceTotals = {
  subtotalMinor: number;
  discountMinor: number;
  netMinor: number;
  vatMinor: number;
  totalMinor: number;
};

type PriceSummaryProps = {
  totals: PriceTotals;
  currency: Currency;
  vatRateBp: number;
  couponCode?: string | null;
};

/** Basis points to a percentage label without float arithmetic noise (2000 -> "20", 1250 -> "12.5"). */
const percentLabel = (bp: number): string => String(Number((bp / 100).toFixed(2)));

function Row({ label, children, bold }: { label: string; children: React.ReactNode; bold?: boolean }) {
  return (
    <Group justify="space-between" wrap="nowrap">
      <Text fw={bold ? 700 : undefined}>{label}</Text>
      {children}
    </Group>
  );
}

export function PriceSummary({ totals, currency, vatRateBp, couponCode }: PriceSummaryProps) {
  const money = (amountMinor: number, bold?: boolean) => (
    <MoneyText amountMinor={amountMinor} currency={currency} fw={bold ? 700 : undefined} />
  );
  return (
    <Stack gap="xs" aria-label="Price summary">
      <Row label="Subtotal">{money(totals.subtotalMinor)}</Row>
      {totals.discountMinor > 0 && (
        <Row label={couponCode ? `Discount (${couponCode})` : 'Discount'}>
          <MoneyText amountMinor={-totals.discountMinor} currency={currency} c="green" />
        </Row>
      )}
      <Row label="Net">{money(totals.netMinor)}</Row>
      <Row label={`VAT (${percentLabel(vatRateBp)}%)`}>{money(totals.vatMinor)}</Row>
      <Divider />
      <Row label="Total" bold>{money(totals.totalMinor, true)}</Row>
    </Stack>
  );
}
