const TAG_LABELS_EN = {
  gorsel: 'visual',
  goruntu: 'image',
  resim: 'image',
  fotograf: 'photo',
  video: 'video',
  animasyon: 'animation',
  ses: 'audio',
  muzik: 'music',
  sesli: 'voice',
  konusma: 'speech',
  metin: 'text',
  yazi: 'writing',
  yazarlik: 'writing',
  icerik: 'content',
  ozet: 'summary',
  ceviri: 'translation',
  kod: 'code',
  yazilim: 'software',
  tasarim: 'design',
  pazarlama: 'marketing',
  seo: 'seo',
  uretkenlik: 'productivity',
  otomasyon: 'automation',
  ajan: 'agent',
  ajanlar: 'agents',
  chatbot: 'chatbot',
  asistan: 'assistant',
  arama: 'search',
  egitim: 'education',
  analiz: 'analytics',
  veri: 'data',
  'e-ticaret': 'ecommerce',
  eticaret: 'ecommerce',
  musteri: 'customer',
  destek: 'support',
  'sosyal medya': 'social media',
  'acik kaynak': 'open source',
  ucretsiz: 'free',
  ucretli: 'paid',
  freemium: 'freemium',
  abonelik: 'subscription',
  tarayici: 'browser',
  mobil: 'mobile',
  api: 'api',
  prompt: 'prompt',
  trend: 'trend',
  populer: 'popular',
  yeni: 'new',
  onerilen: 'recommended',
  'one cikan': 'featured',
  turkce: 'turkish',
  ingilizce: 'english',
  'yapay zeka': 'ai',
};

function foldTag(value) {
  return String(value || '')
    .toLocaleLowerCase('tr-TR')
    .replaceAll('ı', 'i')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function formatTagLabel(name, locale = 'tr') {
  const raw = String(name || '').trim();
  if (!raw) return '';
  const hashed = raw.startsWith('#');
  const core = raw.replace(/^#+/, '');
  const translated = locale === 'en' ? TAG_LABELS_EN[foldTag(core)] : null;
  if (locale !== 'en') return raw;
  if (!translated || foldTag(translated) === foldTag(core)) {
    return hashed ? `#${core}` : core;
  }
  return hashed ? `#${translated}` : translated;
}
