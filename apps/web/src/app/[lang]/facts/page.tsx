import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { FACTS_LANGS, FactsTranslated, factsMetadata } from '@/components/guides/FactsTranslated';

export const dynamicParams = false;
type P = { params: Promise<{ lang: string }> };
const find = (lang: string) => FACTS_LANGS.find((l) => l === lang);

export const generateStaticParams = () => FACTS_LANGS.map((lang) => ({ lang }));

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const l = find((await params).lang);
  return l ? factsMetadata(l) : {};
}

export default async function Page({ params }: P) {
  const l = find((await params).lang);
  if (!l) notFound();
  return <FactsTranslated lang={l} />;
}
