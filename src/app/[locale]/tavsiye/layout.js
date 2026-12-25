import { getTranslations } from 'next-intl/server';
import { generatePageMetadata } from '@/utils/seo';

export async function generateMetadata({ params }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Recommendation' });
  const meta = generatePageMetadata({
    title: t('metaTitle'),
    description: t('metaDescription'),
    path: locale === 'en' ? '/en/tavsiye' : '/tavsiye',
    locale,
  });
  return { ...meta, title: { absolute: meta.title } };
}

export default function RecommendationLayout({ children }) {
  return children;
}
