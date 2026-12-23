import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ComparePage, compareMeta } from '@/components/guides/ComparePage';
import { comparisonsFor } from '@/content/compare';
import { pageMetadata } from '@/lib/seo';

export const dynamicParams = false;

export const generateStaticParams = () => comparisonsFor('en').map((c) => ({ slug: c.slug }));

const find = (slug: string) => comparisonsFor('en').find((c) => c.slug === slug);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const c = find((await params).slug);
  return c ? pageMetadata(compareMeta(c)) : {};
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const c = find((await params).slug);
  if (!c) notFound();
  return <ComparePage item={c} />;
}
