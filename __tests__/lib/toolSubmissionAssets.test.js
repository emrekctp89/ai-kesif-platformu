const {
  hasImageMagic,
  inspectScreenshotFile,
  normalizeDemoUrl,
  normalizeSuggestionNote,
  TOOL_SCREENSHOT_MAX_BYTES,
} = require('../../src/lib/toolSubmissionAssets');

describe('tool suggestion assets', () => {
  it('boş dosyayı ekran görüntüsü saymaz', () => {
    expect(inspectScreenshotFile(null)).toEqual({ present: false });
    expect(inspectScreenshotFile({ size: 0, type: 'image/png', name: 'a.png' })).toEqual({
      present: false,
    });
  });

  it('yalnızca png, jpeg ve webp kabul eder ve boyutu sınırlar', () => {
    expect(inspectScreenshotFile({ size: 1200, type: 'image/webp', name: 'ekran.webp' })).toEqual({
      present: true,
      mime: 'image/webp',
      ext: 'webp',
    });
    expect(inspectScreenshotFile({ size: 1200, type: 'image/gif', name: 'a.gif' })).toEqual({
      present: true,
      error: 'type',
    });
    expect(
      inspectScreenshotFile({
        size: TOOL_SCREENSHOT_MAX_BYTES + 1,
        type: 'image/png',
        name: 'big.png',
      })
    ).toEqual({ present: true, error: 'size' });
  });

  it('dosya imzasını mime ile doğrular', () => {
    expect(hasImageMagic(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]), 'image/png')).toBe(
      true
    );
    expect(hasImageMagic(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg')).toBe(true);
    const webp = Buffer.alloc(12);
    webp.write('RIFF', 0, 'ascii');
    webp.write('WEBP', 8, 'ascii');
    expect(hasImageMagic(webp, 'image/webp')).toBe(true);
    expect(hasImageMagic(Buffer.from('not-an-image'), 'image/png')).toBe(false);
  });

  it('demo adresini http(s) ile sınırlar', () => {
    expect(normalizeDemoUrl('')).toEqual({ url: null });
    expect(normalizeDemoUrl('https://www.youtube.com/watch?v=abc')).toEqual({
      url: 'https://www.youtube.com/watch?v=abc',
    });
    expect(normalizeDemoUrl('javascript:alert(1)')).toEqual({ error: 'invalid' });
    expect(normalizeDemoUrl('https://user:pass@example.com/demo')).toEqual({ error: 'invalid' });
  });

  it('öneri notunu boş bırakmaya izin verir, kısa veya uzun notu reddeder', () => {
    expect(normalizeSuggestionNote('   ')).toEqual({ note: null });
    expect(normalizeSuggestionNote('kısa')).toEqual({ error: 'short' });
    expect(normalizeSuggestionNote('Türkçe arayüzü var ve ekip içi özet çıkarıyor.')).toEqual({
      note: 'Türkçe arayüzü var ve ekip içi özet çıkarıyor.',
    });
    expect(normalizeSuggestionNote('a'.repeat(281))).toEqual({ error: 'long' });
  });
});
