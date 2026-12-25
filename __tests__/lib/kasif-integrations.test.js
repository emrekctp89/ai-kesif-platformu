jest.mock('server-only', () => ({}));
jest.mock('@/utils/supabase/server', () => ({ createClient: jest.fn() }));
jest.mock('@/utils/supabase/actions', () => ({ createClient: jest.fn() }));
jest.mock('@/lib/kasif/retrieval', () => ({
  ...jest.requireActual('@/lib/kasif/retrieval'),
  retrievePlatformContext: jest.fn(),
}));
jest.mock('@/lib/kasif/config', () => ({
  assertKasifEnabled: jest.fn(),
}));

import { retrievePlatformContext } from '@/lib/kasif/retrieval';
import { createClient } from '@/utils/supabase/actions';
import { assertKasifEnabled } from '@/lib/kasif/config';
import {
  compareSelectedToolsWithKasif,
  compareToolsWithKasif,
  getKasifAssistantAnswer,
  getKasifRecommendations,
  getKasifWorkmindRecommendations,
} from '@/lib/kasif/integrations';

const toolRecords = [
  {
    id: 1,
    name: 'Slayt Free',
    slug: 'slayt-free',
    description: 'Sunum ve slayt oluşturur',
    pricing_model: 'freemium',
    category: { name: 'Sunum' },
    platforms: ['Web', ''],
    average_rating: 4.62,
    total_ratings: 12,
  },
];

describe('Kâşif site integrations', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    retrievePlatformContext.mockResolvedValue(toolRecords);
  });

  it('tavsiye sayfasının kart sözleşmesine Kâşif sıralaması döndürür', async () => {
    const result = await getKasifRecommendations('Ücretsiz sunum aracı öner');

    expect(result.recommendations).toEqual([
      expect.objectContaining({ name: 'Slayt Free', slug: 'slayt-free' }),
    ]);
    expect(result.recommendations[0].reason).toContain('uygun');
    expect(result.recommendations[0].reason).toContain('ücretsiz veya ücretsiz planlı');
    expect(result.recommendations[0].reason).not.toContain('free-plan');
    expect(result.recommendations[0]).toEqual(
      expect.objectContaining({
        pricingLabel: 'Freemium',
        pricingModel: 'freemium',
        category: 'Sunum',
        platforms: ['Web'],
        averageRating: 4.6,
        totalRatings: 12,
        reasonCodes: expect.arrayContaining(['free-plan']),
      })
    );
    expect(assertKasifEnabled).toHaveBeenCalledTimes(1);
  });

  it('İngilizce tavsiye kartında fiyat ve gerekçe etiketlerini yerelleştirir', async () => {
    const result = await getKasifRecommendations('Recommend a free presentation tool', [], 3, 'en');

    expect(result.recommendations[0].reason).toContain('free or offers a free plan');
    expect(result.recommendations[0].pricingLabel).toBe('Freemium');
    expect(result.recommendations[0].reasonLabels.join(' ')).not.toMatch(/ücretsiz|uygun/);
  });

  it('konsiyerj için grounded cevap ve tıklanabilir araç kaynağı döndürür', async () => {
    const result = await getKasifAssistantAnswer('Sunum hazırlamak için araç öner');

    expect(result.spoken_response).toContain('Slayt Free');
    expect(result.suggested_content).toEqual([
      { type: 'Araç', title: 'Slayt Free', url: '/tr/tool/slayt-free' },
    ]);
    expect(assertKasifEnabled).toHaveBeenCalledTimes(1);
  });

  it('Workmind adımını doğrulanmış Kâşif araç sözleşmesine dönüştürür', async () => {
    const result = await getKasifWorkmindRecommendations({
      goal: 'Yeni ürünümü müşterilere anlatmak istiyorum.',
      label: 'Sunumu hazırla',
      description: 'Ücretsiz bir araçla slayt oluştur.',
      categorySlug: 'sunum',
    });

    expect(retrievePlatformContext).toHaveBeenCalledWith(
      'Yeni ürünümü müşterilere anlatmak istiyorum. Sunumu hazırla. Ücretsiz bir araçla slayt oluştur. sunum'
    );
    expect(result).toEqual([
      expect.objectContaining({
        id: 1,
        name: 'Slayt Free',
        slug: 'slayt-free',
        kasifReason: expect.stringContaining('uygun'),
      }),
    ]);
  });

  it('karşılaştırmayı yalnızca verilen platform kayıtlarından üretir', () => {
    const result = compareToolsWithKasif([
      {
        name: 'Araç A',
        category_name: 'Kodlama',
        pricing_model: 'Freemium',
        average_rating: 4.7,
        total_ratings: 12,
        platforms: ['Web'],
      },
      {
        name: 'Araç B',
        description: 'Toplantı notlarını özetler.',
        average_rating: 0,
        total_ratings: 0,
      },
    ]);

    expect(result.comparison_summary).toContain('Araç A 4.7/5');
    expect(result.detailed_analysis).toHaveLength(2);
    expect(result.detailed_analysis[0].pros).toContain('Fiyat modeli: Freemium');
    expect(result.detailed_analysis[1].cons).toContain(
      'Karar vermek için kullanıcı puanı verisi sınırlı.'
    );
  });

  it('client alanlarına güvenmeden seçili araçları veritabanından yeniden okur', async () => {
    const eq = jest.fn().mockResolvedValue({
      data: [
        { name: 'Araç A', slug: 'arac-a', average_rating: 4.5, total_ratings: 10 },
        { name: 'Araç B', slug: 'arac-b', average_rating: 4, total_ratings: 8 },
      ],
      error: null,
    });
    const inFilter = jest.fn(() => ({ eq }));
    const select = jest.fn(() => ({ in: inFilter }));
    createClient.mockResolvedValue({ from: jest.fn(() => ({ select })) });

    const result = await compareSelectedToolsWithKasif(['arac-b', 'arac-a']);

    expect(inFilter).toHaveBeenCalledWith('slug', ['arac-b', 'arac-a']);
    expect(result.detailed_analysis.map((tool) => tool.tool_name)).toEqual(['Araç B', 'Araç A']);
    expect(assertKasifEnabled).toHaveBeenCalledTimes(1);
  });

  it('özellik bayrağı kapalıyken platform verisine erişmez', async () => {
    assertKasifEnabled.mockImplementationOnce(() => {
      throw new Error('KASIF_DISABLED');
    });

    await expect(getKasifRecommendations('Ücretsiz sunum aracı öner')).rejects.toThrow(
      'KASIF_DISABLED'
    );
    expect(retrievePlatformContext).not.toHaveBeenCalled();
  });
});
