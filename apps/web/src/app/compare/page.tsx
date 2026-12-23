import type { Metadata } from 'next';
import Link from 'next/link';
import { JsonLd } from '@/components/JsonLd';
import { PageHeader } from '@/components/PageHeader';
import { comparePath } from '@/components/guides/ComparePage';
import { COMPARISONS, NOTE } from '@/content/compare';
import { breadcrumbJsonLd, pageMetadata, pageTitle } from '@/lib/seo';

export const metadata: Metadata = pageMetadata({
  title: pageTitle('Compare SlideDeck with other ways to fix a PowerPoint'),
  description:
    'Fair comparisons: fixing by hand, PowerPoint Designer, Canva, online file utilities, AI generators and chatbots, and when each is the right choice.',
  path: '/compare',
});

export default function ComparePageIndex() {
  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Compare', path: '/compare' },
        ])}
      />
      <PageHeader
        eyebrow="Compare"
        title="SlideDeck compared with other options"
        lead="What each option is for, where it is the better choice and where SlideDeck is."
      />
      <ul className="mt-10 divide-y divide-line border-y border-line">
        {COMPARISONS.map((c) => (
          <li key={c.slug}>
            <Link href={comparePath(c)} className="group block py-4">
              <span className="font-semibold text-ink group-hover:text-brand-text">{c.title}</span>
              <span className="mt-1 block max-w-[70ch] text-sm text-muted">{c.description}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-muted">{NOTE}</p>
    </>
  );
}
