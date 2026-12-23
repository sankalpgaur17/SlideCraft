import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CompareIndex, compareIndexMeta } from '@/components/guides/CompareIndex';
import { comparisonsFor } from '@/content/compare';
import { isLang, OTHER_LANGS } from '@/content/langs';
import { pageMetadata } from '@/lib/seo';

export const dynamicParams = false;
type P = { params: Promise<{ lang: string }> };

export const generateStaticParams = () =>
  OTHER_LANGS.filter((l) => comparisonsFor(l).length > 0).map((lang) => ({ lang }));

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { lang } = await params;
  return isLang(lang) ? pageMetadata(compareIndexMeta(lang)) : {};
}

export default async function Page({ params }: P) {
  const { lang } = await params;
  if (!isLang(lang) || lang === 'en') notFound();
  return <CompareIndex lang={lang} />;
}
