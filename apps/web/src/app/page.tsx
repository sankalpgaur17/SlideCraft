import type { Metadata } from 'next';
import { HomeDropZone } from '@/components/HomeDropZone';
import { JsonLd } from '@/components/JsonLd';
import { ToolList } from '@/components/ToolList';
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
          Fonts, sizes, colours, layout and more — free to start, no sign-up, your file stays on
          your device.
        </p>
        <div className="mt-6">
          <HomeDropZone />
        </div>
        <p className="mt-2 text-sm text-muted">
          Starts with <span className="font-medium text-ink">Fix fonts</span>. Your file is
          processed in your browser and never uploaded.
        </p>
      </section>
      <section id="tools" aria-labelledby="tools-title" className="mt-12 scroll-mt-16">
        <h2 id="tools-title" className="text-xl font-semibold tracking-tight text-ink">
          All tools
        </h2>
        <p className="mt-1 mb-6 text-sm text-muted">Fix fonts is live. The rest are on the way.</p>
        <ToolList />
      </section>
    </>
  );
}
