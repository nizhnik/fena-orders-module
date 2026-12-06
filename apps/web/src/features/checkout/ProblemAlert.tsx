import { Button, Stack } from '@mantine/core';
import { ErrorAlert } from '../../components/ErrorAlert';
import { problemProductId } from './checkout-errors';

type ProblemAlertProps = { error: unknown; onRetry: () => void; onRemoveProduct: (productId: string) => void };

/** Quote/order error; stock and pricing problems offer removing the named product. */
export function ProblemAlert({ error, onRetry, onRemoveProduct }: ProblemAlertProps) {
  const productId = problemProductId(error);
  return (
    <Stack gap="xs" align="flex-start">
      <ErrorAlert error={error} onRetry={productId ? undefined : onRetry} />
      {productId && <Button color="red" variant="light" onClick={() => onRemoveProduct(productId)}>Remove from basket</Button>}
    </Stack>
  );
}
