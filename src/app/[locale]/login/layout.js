import { getTranslations } from 'next-intl/server';
import { generatePageMetadata } from '@/utils/seo';

export async function generateMetadata({ params }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Auth' });
  const meta = generatePageMetadata({
    title: t('loginMetaTitle'),
    description: t('loginMetaDescription'),
    path: locale === 'en' ? '/en/login' : '/login',
    locale,
  });
  return { ...meta, title: { absolute: meta.title } };
}

export default function LoginLayout({ children }) {
  return children;
}
