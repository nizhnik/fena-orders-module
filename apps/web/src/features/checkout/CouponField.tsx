import type { Currency } from '@fena/contracts';
import { Anchor, Badge, CloseButton, Group, Text } from '@mantine/core';
import { useState } from 'react';
import type { ApiError } from '../../api/client';
import { MoneyText } from '../../components/MoneyText';
import { CouponForm, type CouponSuggestion } from './CouponForm';

type CouponFieldProps = {
  applied: { code: string; savedMinor: number; currency: Currency } | null;
  suggestions: CouponSuggestion[];
  error: ApiError | null;
  onApply: (code: string) => void;
  onRemove: () => void;
};

export function CouponField({ applied, suggestions, error, onApply, onRemove }: CouponFieldProps) {
  const [open, setOpen] = useState(false);

  if (applied) {
    return (
      <Group justify="space-between">
        <Group gap={4} wrap="nowrap">
          <Badge size="lg" variant="light">{applied.code}</Badge>
          <CloseButton aria-label={`Remove coupon ${applied.code}`} onClick={onRemove} />
        </Group>
        <Text size="sm" c="green">You save <MoneyText amountMinor={applied.savedMinor} currency={applied.currency} /></Text>
      </Group>
    );
  }
  if (!open && !error) {
    return <Anchor component="button" type="button" size="sm" onClick={() => setOpen(true)}>Have a coupon?</Anchor>;
  }
  return <CouponForm suggestions={suggestions} error={error} onApply={onApply} />;
}
