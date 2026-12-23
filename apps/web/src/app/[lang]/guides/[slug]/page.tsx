import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { GuidePage, guideMeta } from '@/components/guides/GuidePage';
import { guideBySlug, GUIDES } from '@/content/guides';
import { isLang } from '@/content/langs';
import { pageMetadata } from '@/lib/seo';

export const dynamicParams = false;
type P = { params: Promise<{ lang: string; slug: string }> };

export const generateStaticParams = () =>
  GUIDES.filter((g) => g.lang !== 'en').map((g) => ({ lang: g.lang, slug: g.slug }));

const find = async (params: P['params']) => {
  const { lang, slug } = await params;
  return isLang(lang) ? guideBySlug(lang, slug) : undefined;
};

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const g = await find(params);
  return g ? pageMetadata(guideMeta(g)) : {};
}

export default async function Page({ params }: P) {
  const g = await find(params);
  if (!g) notFound();
  return <GuidePage guide={g} />;
}
