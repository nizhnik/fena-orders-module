import { createTransport } from 'nodemailer';
import type { Config } from '../../shared/config.js';
import type { Mailer } from './mailer.js';

/** SMTP adapter (Mailpit locally). `messageId` lets the provider deduplicate re-sends. */
export function createSmtpMailer(config: Config): Mailer {
  const transport = createTransport({ host: config.smtp.host, port: config.smtp.port, secure: false });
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
