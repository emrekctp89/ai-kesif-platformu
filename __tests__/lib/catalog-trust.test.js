const { rankSimilarTools } = require('../../src/lib/similarTools');
const {
  isAutoPaperBlurb,
  matchComparePresets,
  publicPostDescription,
} = require('../../src/lib/contentQuality');

describe('similar tool ranking', () => {
  const current = {
    slug: 'glean',
    name: 'Glean',
    description: 'Invoice automation for finance teams that sorts bills and approvals.',
  };

  it('tercihen aynı işi anlatan aracı, aynı kategorideki rastgele asistana tercih eder', () => {
    const ranked = rankSimilarTools(current, [
      {
        slug: 'gemini',
        name: 'Google Gemini',
        description: 'Multimodal chat assistant for writing and search.',
      },
      {
        slug: 'bill-ai',
        name: 'Bill AI',
        description: 'Invoice automation that sorts bills for finance approvals.',
        is_featured: true,
      },
    ]);
    expect(ranked[0].slug).toBe('bill-ai');
    expect(ranked[0].overlap).toBeGreaterThan(0);
  });
});

describe('paper blurbs and compare presets', () => {
  it('doğrulanmamış makale-araç cümlesini yakalar ve yerine güvenli metin koyar', () => {
    const post = {
      title: 'Attention is All You Need',
      description: '"Fireflies.ai" aracının arkasındaki bilimsel makalenin özeti.',
    };
    expect(isAutoPaperBlurb(post)).toBe(true);
    expect(publicPostDescription(post, 'tr')).toMatch(/doğrulanmadığı/);
    expect(publicPostDescription(post, 'tr')).not.toMatch(/Fireflies/);
  });

  it('katalogda olan araçlardan hazır karşılaştırma grupları kurar', () => {
    const groups = matchComparePresets([
      { name: 'ChatGPT', slug: 'chatgpt-4o' },
      { name: 'Claude', slug: 'claude' },
      { name: 'PicOnTap', slug: 'picontap' },
      { name: 'Midjourney', slug: 'midjourney' },
    ]);
    expect(groups.map((group) => group.id)).toEqual(['assistants']);
    expect(groups[0].tools.map((tool) => tool.slug)).toEqual(['chatgpt-4o', 'claude']);
  });
});
