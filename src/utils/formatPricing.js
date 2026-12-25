const EXACT_PRICING = {
  Ücretsiz: 'free',
  Freemium: 'freemium',
  Abonelik: 'subscription',
  'Tek Seferlik Ödeme': 'oneTimeFull',
};

const PRICING_REPLACEMENTS = [
  ['Tek Seferlik Ödeme', 'oneTimeFull'],
  ['Tek Seferlik', 'oneTime'],
  ['Ücretsiz', 'free'],
  ['Freemium', 'freemium'],
  ['Abonelik', 'subscription'],
  ['Aylık', 'monthly'],
  ['Yıllık', 'yearly'],
  ['Kredi', 'credits'],
  ['Ücretli', 'paid'],
];

export function formatPricing(pricingString, t) {
  if (!pricingString) return null;

  const exact = EXACT_PRICING[String(pricingString).trim()];
  if (exact) return t(exact);

  let formatted = String(pricingString);
  PRICING_REPLACEMENTS.forEach(([source, key]) => {
    const label = t(key);
    if (label) {
      formatted = formatted.replace(new RegExp(source, 'gi'), label);
    }
  });

  return formatted;
}

export function formatPlatform(platform, chromeLabel) {
  if (platform === 'Chrome Uzantısı') return chromeLabel || platform;
  return platform;
}
