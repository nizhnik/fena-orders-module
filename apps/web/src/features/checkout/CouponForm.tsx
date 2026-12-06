import { Button, Group, Stack, Text, TextInput } from '@mantine/core';
import { useState } from 'react';
import type { ApiError } from '../../api/client';
import { inlineErrorText } from '../../lib/error-messages';

export type CouponSuggestion = { code: string; discountBp: number };

type CouponFormProps = { suggestions: CouponSuggestion[]; error: ApiError | null; onApply: (code: string) => void };

/** Input + Apply (Enter applies), the coupon error beneath, and the customer's available coupons. */
export function CouponForm({ suggestions, error, onApply }: CouponFormProps) {
  const [text, setText] = useState('');
  const apply = () => {
    if (text.trim()) onApply(text);
    setText('');
  };
  return (
    <Stack gap="xs">
      <Group align="flex-end" wrap="nowrap">
        <TextInput
          label="Coupon code" value={text} style={{ flex: 1 }}
          onChange={(event) => setText(event.currentTarget.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); apply(); } }}
        />
        <Button variant="light" onClick={apply}>Apply</Button>
      </Group>
      {error && <Text size="sm" c="red" role="alert">{inlineErrorText(error.code, error.details)}</Text>}
      {suggestions.length > 0 && (
        <Group gap="xs">
          {suggestions.map((coupon) => (
            <Button key={coupon.code} size="compact-sm" variant="default" onClick={() => onApply(coupon.code)}>
              {coupon.code} ({coupon.discountBp / 100}% off)
            </Button>
          ))}
        </Group>
      )}
    </Stack>
  );
}
