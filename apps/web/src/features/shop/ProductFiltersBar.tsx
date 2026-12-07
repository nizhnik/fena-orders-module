import { CloseButton, Group, SegmentedControl, Switch, TextInput } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import type { CategoryFilter, ProductFilters } from './product-filters';

const CATEGORIES: { value: CategoryFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'furniture', label: 'Furniture' },
  { value: 'electronics', label: 'Electronics' },
  { value: 'other', label: 'Other' },
];

type ProductFiltersBarProps = { filters: ProductFilters; onChange: (filters: ProductFilters) => void };

export function ProductFiltersBar({ filters, onChange }: ProductFiltersBarProps) {
  const set = (change: Partial<ProductFilters>) => onChange({ ...filters, ...change });
  return (
    <Group mb="lg" gap="md" align="center" wrap="wrap">
      <TextInput
        aria-label="Search products" placeholder="Search products" leftSection={<IconSearch size={16} />}
        value={filters.search} onChange={(event) => set({ search: event.currentTarget.value })}
        rightSection={filters.search ? <CloseButton size="sm" aria-label="Clear search" onClick={() => set({ search: '' })} /> : null}
        style={{ flex: '1 1 220px', maxWidth: 360 }}
      />
      <SegmentedControl aria-label="Category" data={CATEGORIES} value={filters.category}
        onChange={(value) => set({ category: value as CategoryFilter })} />
      <Switch label="Available only" checked={filters.availableOnly} onChange={(event) => set({ availableOnly: event.currentTarget.checked })} />
    </Group>
  );
}
