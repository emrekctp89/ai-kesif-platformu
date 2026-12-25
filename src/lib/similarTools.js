const STOP_WORDS = new Set([
  'ile',
  'icin',
  'için',
  'olan',
  'veya',
  'and',
  'the',
  'with',
  'for',
  'bir',
  'bu',
  'that',
  'this',
  'from',
  'your',
  'you',
  'bir',
  'daha',
  'gibi',
  'arac',
  'araci',
  'tool',
  'tools',
  'using',
  'into',
]);

function tokens(value) {
  return String(value || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .split(/[^a-z0-9ğüşöçı]+/i)
    .map((token) => token.trim())
    .filter((token) => token.length > 3 && !STOP_WORDS.has(token));
}

/**
 * Rank same-category tools by shared wording, then featured/promoted placement.
 * @param {{ name?: string, description?: string }} current
 * @param {Array} candidates
 * @param {number} [limit]
 */
export function rankSimilarTools(current, candidates, limit = 6) {
  const currentTokens = new Set(tokens(`${current?.name || ''} ${current?.description || ''}`));

  return (candidates || [])
    .filter((tool) => tool && tool.slug && tool.slug !== current?.slug)
    .map((tool) => {
      const toolTokens = tokens(`${tool.name || ''} ${tool.description || ''}`);
      let overlap = 0;
      for (const token of toolTokens) {
        if (currentTokens.has(token)) overlap += 1;
      }
      const descriptionLength = String(tool.description || '').trim().length;
      const substance = descriptionLength >= 80 ? 2 : descriptionLength >= 40 ? 1 : -2;
      const score =
        overlap * 3 +
        (tool.is_featured ? 4 : 0) +
        (tool.is_promoted ? 3 : 0) +
        substance;
      return { tool, score, overlap };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        String(a.tool.name || '').localeCompare(String(b.tool.name || ''), 'tr')
    )
    .slice(0, limit)
    .map(({ tool, overlap }) => ({ ...tool, overlap }));
}
