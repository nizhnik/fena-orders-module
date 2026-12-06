import { formatMoney } from './format-money';

describe('formatMoney', () => {
  it('formats GBP minor units', () => expect(formatMoney(7196, 'GBP')).toBe('£71.96'));
  it('formats EUR minor units', () => expect(formatMoney(1230, 'EUR')).toBe('€12.30'));
  it('formats zero and large amounts', () => {
    expect(formatMoney(0, 'GBP')).toBe('£0.00');
    expect(formatMoney(123456789, 'GBP')).toBe('£1,234,567.89');
  });
});
