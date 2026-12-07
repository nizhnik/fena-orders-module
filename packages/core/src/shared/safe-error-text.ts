/** Longest error text stored on a refund / notification or written to an order event. */
export const MAX_ERROR_TEXT_LENGTH = 500;

const EMAIL_ADDRESS = /[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+/gi;

/**
 * Error text that is safe to store, log and return: email addresses masked (SMTP replies often quote
 * the recipient), then capped. Masking runs first so a cut-off address cannot slip through.
 */
export function safeErrorText(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(EMAIL_ADDRESS, '[email]').slice(0, MAX_ERROR_TEXT_LENGTH);
}
