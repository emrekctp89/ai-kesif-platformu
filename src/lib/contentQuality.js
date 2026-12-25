const PAPER_BLURB =
  /bilimsel makalenin özeti|scientific paper summary|arkasındaki bilimsel/i;

export function isAutoPaperBlurb(post) {
  return PAPER_BLURB.test(String(post?.description || ''));
}

/**
 * Drop the unverified "this is TOOL's paper" sentence from auto-generated posts.
 * @param {{ title?: string, description?: string }} post
 * @param {'tr'|'en'} [locale]
 */
export function publicPostDescription(post, locale = 'tr') {
  if (!isAutoPaperBlurb(post)) return post?.description || '';
  const title = String(post?.title || '').trim() || (locale === 'en' ? 'this paper' : 'bu makale');
  if (locale === 'en') {
    return `Automatic note on “${title}”. The tool link was not verified, so it is not shown as a product review.`;
  }
  return `“${title}” için otomatik makale notu. Araç eşlemesi doğrulanmadığı için ürün incelemesi gibi gösterilmiyor.`;
}

export const COMPARE_PRESETS = [
  { id: 'assistants', needles: ['chatgpt', 'claude', 'gemini'] },
  { id: 'image', needles: ['midjourney', 'leonardo', 'ideogram', 'flux'] },
  { id: 'code', needles: ['cursor', 'copilot', 'windsurf'] },
  { id: 'search', needles: ['perplexity', 'you.com', 'phind'] },
];

/**
 * @param {Array<{ name?: string, slug?: string }>} tools
 */
export function matchComparePresets(tools) {
  const rows = (tools || [])
    .filter((tool) => tool?.slug && tool?.name)
    .map((tool) => ({
      ...tool,
      key: String(tool.name).toLocaleLowerCase('en-US'),
    }));
  const used = new Set();
  const groups = [];

  for (const preset of COMPARE_PRESETS) {
    const picked = [];
    for (const needle of preset.needles) {
      const hit = rows.find((row) => !used.has(row.slug) && row.key.includes(needle));
      if (!hit) continue;
      picked.push({ name: hit.name, slug: hit.slug });
      used.add(hit.slug);
      if (picked.length === 3) break;
    }
    if (picked.length >= 2) groups.push({ id: preset.id, tools: picked });
  }

  return groups;
}
