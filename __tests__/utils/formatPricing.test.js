import { formatPlatform, formatPricing } from '../../src/utils/formatPricing';

const en = (key) =>
  ({
    free: 'Free',
    freemium: 'Freemium',
    paid: 'Paid',
    subscription: 'Subscription',
    monthly: 'Monthly',
    yearly: 'Yearly',
    credits: 'Credits',
    oneTime: 'One-time payment',
    oneTimeFull: 'One-time payment',
  })[key];

describe('formatPricing', () => {
  test('translates the pricing values stored by the suggestion form', () => {
    expect(formatPricing('Ücretsiz', en)).toBe('Free');
    expect(formatPricing('Freemium', en)).toBe('Freemium');
    expect(formatPricing('Abonelik', en)).toBe('Subscription');
    expect(formatPricing('Tek Seferlik Ödeme', en)).toBe('One-time payment');
    expect(formatPricing('Aylık $20', en)).toBe('Monthly $20');
  });

  test('translates the stored Chrome extension platform', () => {
    expect(formatPlatform('Chrome Uzantısı', 'Chrome Extension')).toBe('Chrome Extension');
    expect(formatPlatform('Web', 'Chrome Extension')).toBe('Web');
  });
});
