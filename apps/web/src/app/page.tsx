import type { Metadata } from 'next';
import { HomeDropZone } from '@/components/HomeDropZone';
import { JsonLd } from '@/components/JsonLd';
import { ToolList } from '@/components/ToolList';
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
  return (
    <>
      <JsonLd data={organizationJsonLd()} />
      <JsonLd data={websiteJsonLd()} />
      <section>
        <h1 className="text-[28px] leading-tight font-bold tracking-tight text-ink sm:text-[32px]">
          Fix any PowerPoint in seconds
        </h1>
        <p className="mt-2 text-muted">
          Fix fonts, compress, merge, split, clean and check PowerPoint files. Free, no sign-up.
        </p>
        <div className="mt-6">
          <HomeDropZone />
        </div>
        <p className="mt-2 text-sm text-muted">
          Drop a deck to <span className="font-medium text-ink">fix its fonts</span>, or pick a tool
          below. Your file is processed in your browser and never uploaded.
        </p>
      </section>
      <section id="tools" aria-labelledby="tools-title" className="mt-12 scroll-mt-16">
        <h2 id="tools-title" className="text-xl font-semibold tracking-tight text-ink">
          All tools
        </h2>
        <p className="mt-1 mb-6 text-sm text-muted">
          {LIVE_TOOLS.length} tools are live and free. The rest are on the way.
        </p>
        <ToolList />
      </section>
    </>
  );
}
