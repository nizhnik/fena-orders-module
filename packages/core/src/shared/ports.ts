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
  authorise(input: {
    orderId: string;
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
