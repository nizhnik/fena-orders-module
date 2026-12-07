import { createTransport } from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport/index.js';
import type { Config } from '../../shared/config.js';
import type { Mailer } from './mailer.js';

/** Each SMTP phase is bounded well below the notification.send job expiry (60 s), so a hung server fails a retry. */
const SMTP_TIMEOUT_MS = 15_000;

export function smtpTransportOptions(config: Config): SMTPTransport.Options {
  return {
    host: config.smtp.host, port: config.smtp.port, secure: false,
    connectionTimeout: SMTP_TIMEOUT_MS, greetingTimeout: SMTP_TIMEOUT_MS, socketTimeout: SMTP_TIMEOUT_MS,
  };
}

/** SMTP adapter (Mailpit locally). `messageId` lets the provider deduplicate re-sends. */
export function createSmtpMailer(config: Config): Mailer {
  const transport = createTransport(smtpTransportOptions(config));
  return {
    async send(message) {
      await transport.sendMail({
        from: config.smtp.from,
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
        messageId: message.messageId,
      });
    },
  };
}
