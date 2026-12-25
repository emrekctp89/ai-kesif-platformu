const SCREENSHOT_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const TOOL_SCREENSHOT_MAX_BYTES = 3 * 1024 * 1024;

export function inspectScreenshotFile(file) {
  if (!file || typeof file !== 'object') return { present: false };
  const size = Number(file.size);
  if (!Number.isFinite(size) || size <= 0) return { present: false };

  const mime = String(file.type || '').toLowerCase();
  const ext = SCREENSHOT_TYPES[mime];
  if (!ext) return { present: true, error: 'type' };
  if (size > TOOL_SCREENSHOT_MAX_BYTES) return { present: true, error: 'size' };

  const name = String(file.name || '');
  if (name.length > 180) return { present: true, error: 'name' };

  return { present: true, mime, ext };
}

export function hasImageMagic(bytes, mime) {
  const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes || []);
  if (mime === 'image/png') {
    return buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e;
  }
  if (mime === 'image/jpeg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mime === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP'
    );
  }
  return false;
}

export async function readScreenshotMagic(file, mime) {
  if (!file || typeof file.slice !== 'function' || typeof file.arrayBuffer !== 'function') {
    return false;
  }
  const header = await file.slice(0, 16).arrayBuffer();
  return hasImageMagic(header, mime);
}

export function normalizeDemoUrl(raw) {
  const value = String(raw || '').trim();
  if (!value) return { url: null };

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return { error: 'invalid' };
  }

  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    return { error: 'invalid' };
  }

  const url = parsed.toString();
  if (url.length > 500) return { error: 'invalid' };
  return { url };
}

export function normalizeSuggestionNote(raw) {
  const note = String(raw || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!note) return { note: null };
  if (note.length < 8) return { error: 'short' };
  if (note.length > 280) return { error: 'long' };
  return { note };
}
