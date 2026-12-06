import { Alert, Button, Text } from '@mantine/core';
import { ApiError } from '../api/client';
import { errorMessages, unknownErrorMessage } from '../lib/error-messages';

type ErrorAlertProps = { error: unknown; onRetry?: () => void };

export function ErrorAlert({ error, onRetry }: ErrorAlertProps) {
  const { title, fix } = error instanceof ApiError
    ? errorMessages[error.code](error.details)
    : unknownErrorMessage;
  return (
    <Alert color="red" title={title} role="alert">
      <Text size="sm">{fix}</Text>
      {onRetry && <Button mt="sm" size="xs" variant="light" color="red" onClick={onRetry}>Try again</Button>}
    </Alert>
  );
}
