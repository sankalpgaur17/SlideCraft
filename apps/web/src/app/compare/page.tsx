import type { Metadata } from 'next';
import { CompareIndex, compareIndexMeta } from '@/components/guides/CompareIndex';
import { pageMetadata } from '@/lib/seo';

export const metadata: Metadata = pageMetadata(compareIndexMeta('en'));

export default function ComparePageIndex() {
  return <CompareIndex lang="en" />;
}
