import { describe, expect, it } from 'vitest';
import { testConfig } from '../../../test/deps.js';
import { smtpTransportOptions } from './smtp-mailer.js';

describe('smtpTransportOptions', () => {
  it('bounds every SMTP phase below the notification.send job expiry (60 s)', () => {
    const options = smtpTransportOptions(testConfig('postgres://unused'));
    expect(options).toMatchObject({
      host: 'localhost', port: 1025, connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 15_000,
    });
  });
});
