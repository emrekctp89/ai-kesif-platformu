import { formatTagLabel } from '../../src/lib/tagLocalization';

describe('formatTagLabel', () => {
  test('translates known Turkish tool tags on English pages', () => {
    expect(formatTagLabel('#görsel', 'en')).toBe('#visual');
    expect(formatTagLabel('#ücretsiz', 'en')).toBe('#free');
    expect(formatTagLabel('Chatbot', 'en')).toBe('Chatbot');
    expect(formatTagLabel('#trend', 'en')).toBe('#trend');
  });

  test('keeps the stored label on Turkish pages', () => {
    expect(formatTagLabel('#görsel', 'tr')).toBe('#görsel');
    expect(formatTagLabel('#ücretsiz', 'tr')).toBe('#ücretsiz');
  });
});
