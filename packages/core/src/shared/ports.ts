import type { Currency, PaymentOutcome } from '@fena/contracts';

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  messageId: string;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

export interface PaymentProvider {
  /** `idempotencyKey` is the customer's payment-attempt key: a real provider dedupes a retried charge on it. */
  authorise(input: {
    orderId: string;
    idempotencyKey: string;
    amountMinor: number;
    currency: Currency;
    outcome: PaymentOutcome;
  }): Promise<{ outcome: PaymentOutcome; providerReference: string; declineReason: string | null }>;
}

export interface RefundProvider {
  refund(input: {
    refundId: string;
    amountMinor: number;
    currency: Currency;
  }): Promise<{ providerReference: string }>;
}
