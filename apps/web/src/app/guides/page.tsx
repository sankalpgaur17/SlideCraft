import type { Metadata } from 'next';
import { GuideIndex, indexMeta } from '@/components/guides/GuideIndex';
import { pageMetadata } from '@/lib/seo';

export const metadata: Metadata = pageMetadata(indexMeta('en'));

export default function GuidesPage() {
  return <GuideIndex lang="en" />;
}
