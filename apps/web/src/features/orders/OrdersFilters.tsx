import { Group, Select } from '@mantine/core';
import { statusPresentation } from '../../lib/status-presentation';
import type { OrderFilterName } from './useOrdersList';

type OrdersFiltersProps = {
  values: { orderStatus?: string; paymentStatus?: string };
  onChange: (name: OrderFilterName, value: string | null) => void;
};

const options = (table: Record<string, { label: string }>) =>
  Object.entries(table).map(([value, { label }]) => ({ value, label }));

export function OrdersFilters({ values, onChange }: OrdersFiltersProps) {
  return (
    <Group mb="md" grow>
      <Select label="Order status" placeholder="All" clearable data={options(statusPresentation.order)}
        value={values.orderStatus ?? null} onChange={(value) => onChange('orderStatus', value)} />
      <Select label="Payment status" placeholder="All" clearable data={options(statusPresentation.payment)}
        value={values.paymentStatus ?? null} onChange={(value) => onChange('paymentStatus', value)} />
    </Group>
  );
}
