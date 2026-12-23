import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ComparePage, compareMeta } from '@/components/guides/ComparePage';
import { COMPARISONS, comparisonsFor } from '@/content/compare';
import { isLang } from '@/content/langs';
import { pageMetadata } from '@/lib/seo';

export const dynamicParams = false;
type P = { params: Promise<{ lang: string; slug: string }> };

export const generateStaticParams = () =>
  COMPARISONS.filter((c) => c.lang && c.lang !== 'en').map((c) => ({
    lang: c.lang as string,
    slug: c.slug,
  }));

const find = async (params: P['params']) => {
  const { lang, slug } = await params;
  return isLang(lang) ? comparisonsFor(lang).find((c) => c.slug === slug) : undefined;
};

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const c = await find(params);
  return c ? pageMetadata(compareMeta(c)) : {};
}

export default async function Page({ params }: P) {
  const c = await find(params);
  if (!c) notFound();
  return <ComparePage item={c} />;
}
