import type { Metadata } from 'next';
import { GuideIndex } from '@/components/guides/GuideIndex';
import { pageMetadata, pageTitle } from '@/lib/seo';

export const metadata: Metadata = pageMetadata({
  title: pageTitle('PowerPoint guides'),
  description:
    'Plain how-to guides for PowerPoint: compress, merge and split decks, fix fonts and stretched images, convert 4:3 to 16:9, translate, shorten text and more.',
  path: '/guides',
  languages: { en: '/guides', hi: '/hi/guides', 'x-default': '/guides' },
});

export default function GuidesPage() {
  return <GuideIndex lang="en" />;
}
