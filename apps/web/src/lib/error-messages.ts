import type { ErrorCode } from '@fena/contracts';

export type ErrorMessage = { title: string; fix: string };
type Details = Record<string, unknown> | undefined;

const text = (details: Details, key: string, fallback: string): string => {
  const value = details?.[key];
  return typeof value === 'string' && value ? value : fallback;
};

/** ErrorCode -> plain-English cause and fix. One place, so every page words errors the same way. */
export const errorMessages: Record<ErrorCode | 'NETWORK', (details: Details) => ErrorMessage> = {
  VALIDATION_FAILED: () => ({ title: 'Some details are not valid.', fix: 'Check the highlighted fields and try again.' }),
  UNAUTHENTICATED: () => ({ title: 'Your session has ended.', fix: 'Enter your email again to continue.' }),
  EMAIL_MISMATCH: () => ({ title: 'That email does not match your account.', fix: 'Use the email you signed in with.' }),
  CUSTOMER_NOT_FOUND: () => ({ title: 'We could not find a customer with that email.', fix: 'Check the spelling and try again.' }),
  PRODUCT_NOT_FOUND: () => ({ title: 'A product in your basket is no longer available.', fix: 'Remove it from your basket and continue.' }),
  PRODUCT_NOT_PRICED_IN_CURRENCY: (d) => ({
    title: `${text(d, 'productName', 'A product')} cannot be bought in your currency.`,
    fix: 'Remove it from your basket to continue.',
  }),
  OUT_OF_STOCK: (d) => ({
    title: `${text(d, 'productName', 'A product')} is out of stock.`,
    fix: 'Lower the quantity or remove it from your basket.',
  }),
  COUPON_NOT_FOUND: () => ({ title: 'That coupon code is not one of yours.', fix: 'Check the code, or continue without a coupon.' }),
  COUPON_EXPIRED: () => ({ title: 'That coupon has expired.', fix: 'Remove it to continue at the full price.' }),
  COUPON_NOT_APPLICABLE: () => ({ title: 'That coupon does not apply to anything in your basket.', fix: 'Add a product from its category or remove the coupon.' }),
  COUPON_ALREADY_USED: () => ({ title: 'That coupon has already been used.', fix: 'Remove it to continue at the full price.' }),
  QUOTE_CHANGED: () => ({ title: 'The price changed while you were checking out.', fix: 'Review the updated total, then place your order again.' }),
  ORDER_NOT_FOUND: () => ({ title: 'We could not find that order.', fix: 'Go back to your orders and pick it from the list.' }),
  NOTIFICATION_NOT_FOUND: () => ({ title: 'We could not find that email.', fix: 'Refresh the order and try again.' }),
  INVALID_TRANSITION: () => ({ title: 'This order has changed, so that action is no longer available.', fix: 'Refresh the order to see what you can do next.' }),
  IDEMPOTENCY_KEY_REQUIRED: () => ({ title: 'The request could not be sent safely.', fix: 'Reload the page and try again.' }),
  IDEMPOTENCY_KEY_REUSED: () => ({ title: 'That request was already used for something different.', fix: 'Reload the page and try again.' }),
  RATE_LIMITED: () => ({ title: 'Too many requests in a short time.', fix: 'Wait a few seconds and try again.' }),
  INTERNAL: () => ({ title: 'Something went wrong on our side.', fix: 'Try again in a moment.' }),
  NETWORK: () => ({ title: 'We could not reach the server.', fix: 'Check your connection and try again.' }),
};

export const unknownErrorMessage: ErrorMessage = {
  title: 'Something went wrong.',
  fix: 'Try again in a moment.',
};

/** One-line "cause fix" text for inline field messages. */
export function inlineErrorText(code: ErrorCode | 'NETWORK', details?: Record<string, unknown>): string {
  const { title, fix } = errorMessages[code](details);
  return `${title} ${fix}`;
}
