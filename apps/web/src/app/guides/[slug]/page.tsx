import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { GuidePage, guideMeta } from '@/components/guides/GuidePage';
import { guideBySlug, guidesFor } from '@/content/guides';
import { pageMetadata } from '@/lib/seo';

export const dynamicParams = false;

export const generateStaticParams = () => guidesFor('en').map((g) => ({ slug: g.slug }));

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const g = guideBySlug('en', (await params).slug);
  return g ? pageMetadata(guideMeta(g)) : {};
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const g = guideBySlug('en', (await params).slug);
  if (!g) notFound();
  return <GuidePage guide={g} />;
}
