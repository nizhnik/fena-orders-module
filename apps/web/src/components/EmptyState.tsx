import { Button, Stack, Text, Title } from '@mantine/core';
import { Link } from 'react-router-dom';

type EmptyStateProps = {
  title: string;
  description?: string;
  action?: { label: string; to: string } | { label: string; onClick: () => void };
};

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <Stack align="center" gap="xs" py="xl">
      <Title order={3}>{title}</Title>
      {description && <Text c="dimmed" ta="center">{description}</Text>}
      {action && ('to' in action
        ? <Button component={Link} to={action.to} mt="sm">{action.label}</Button>
        : <Button onClick={action.onClick} mt="sm">{action.label}</Button>)}
    </Stack>
  );
}
