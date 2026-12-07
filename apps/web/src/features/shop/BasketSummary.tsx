import type { QuoteDto } from '@fena/contracts';
import { Box, Skeleton } from '@mantine/core';
import { ErrorAlert } from '../../components/ErrorAlert';
import { PriceSummary } from '../../components/PriceSummary';

type BasketSummaryProps = {
  /** Latest quote, or the previous one while a changed basket is being priced. */
  quote: QuoteDto | undefined;
  error: unknown;
  /** Prices on screen are not yet for the current basket. */
  updating: boolean;
  onRetry: () => void;
};

/**
 * Keeps the last prices on screen (dimmed) while new ones load, so a quantity change never
 * swaps the summary for a placeholder. A skeleton appears only before the first quote.
 */
export function BasketSummary({ quote, error, updating, onRetry }: BasketSummaryProps) {
  if (error && !updating) return <ErrorAlert error={error} onRetry={onRetry} />;
  if (!quote) return <Skeleton height={140} aria-label="Updating prices" />;
  return (
    <Box aria-busy={updating} style={{ opacity: updating ? 0.55 : 1, transition: 'opacity 150ms ease' }}>
      <PriceSummary totals={quote} currency={quote.currency} vatRateBp={quote.vatRateBp} />
    </Box>
  );
}
