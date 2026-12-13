import type { Metadata } from 'next';
import Link from 'next/link';
import { HomeDropZone } from '@/components/HomeDropZone';
import { JsonLd } from '@/components/JsonLd';
import { LaunchOffer } from '@/components/LaunchOffer';
import { ToolList } from '@/components/ToolList';
import { PRICING } from '@/lib/pricing';
import { LIVE_TOOLS } from '@/lib/tools';
import {
  organizationJsonLd,
  pageMetadata,
  SITE_DESCRIPTION,
  SITE_TITLE,
  websiteJsonLd,
} from '@/lib/seo';

export const metadata: Metadata = pageMetadata({
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  path: '/',
});

export default function HomePage() {
  const free = LIVE_TOOLS.filter((t) => t.plan === 'free').length;
  return (
    <>
      <JsonLd data={organizationJsonLd()} />
      <JsonLd data={websiteJsonLd()} />
      <section>
        <h1 className="text-[28px] leading-tight font-bold tracking-tight text-ink sm:text-[32px]">
          Fix any PowerPoint in seconds
        </h1>
        <p className="mt-3 rounded-md border border-line bg-surface-2 px-4 py-2 text-sm text-ink">
          <strong>Beta:</strong> SlideDeck is open for everyone and we want your feedback.{' '}
          <Link
            href="/feedback"
            className="font-medium text-brand-text underline-offset-2 hover:underline"
          >
            Send feedback
          </Link>{' '}
          ·{' '}
          <Link
            href="/about"
            className="font-medium text-brand-text underline-offset-2 hover:underline"
          >
            About SlideDeck
          </Link>
        </p>
        <p className="mt-4 text-muted">
          Make a deck look professional in one click, or fix fonts, sizes, colours and alignment;
          compress, merge, split, clean and check. No sign-up.
        </p>
        <div className="mt-5">
          <LaunchOffer />
        </div>
        <div className="mt-6">
          <HomeDropZone />
        </div>
        <p className="mt-2 text-sm text-muted">
          Drop a deck to <span className="font-medium text-ink">make it professional</span> - fonts,
          sizes, colours, alignment and pictures in one go. Only want the fonts?{' '}
          <Link
            href="/tools/fix-fonts"
            className="font-medium text-brand-text underline-offset-2 hover:underline"
          >
            Fix fonts
          </Link>
          . Your file is processed in your browser and never uploaded.
        </p>
      </section>
      <section id="tools" aria-labelledby="tools-title" className="mt-12 scroll-mt-16">
        <h2 id="tools-title" className="text-xl font-semibold tracking-tight text-ink">
          All tools
        </h2>
        <p className="mt-1 mb-6 text-sm text-muted">
          {LIVE_TOOLS.length} tools are live, {free} of them always free.{' '}
          {PRICING.paywall === 'off'
            ? 'During the beta every tool is free to use. '
            : 'Premium and Max unlock the rest. '}
          More are on the way.
        </p>
        <ToolList />
      </section>
    </>
  );
}
