import type { Metadata } from 'next';
import { HomeDropZone } from '@/components/HomeDropZone';
import { JsonLd } from '@/components/JsonLd';
import { ToolGrid } from '@/components/ToolGrid';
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
      <section className="mx-auto max-w-3xl px-4 pt-12 pb-10 text-center sm:px-6 sm:pt-20">
        <h1 className="text-4xl font-extrabold tracking-tight text-balance text-ink sm:text-5xl">
          Fix any PowerPoint in seconds
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-pretty text-muted">
          Fonts, sizes, colours, layout and more — free to start, no sign-up, your file stays on
          your device.
        </p>
        <div className="mt-8 text-left">
          <HomeDropZone />
        </div>
        <p className="mt-3 text-sm text-muted">
          Starts with <strong className="font-semibold text-ink">Fix fonts</strong>. Your file is
          processed in your browser and never uploaded.
        </p>
      </section>
      <section
        id="tools"
        aria-labelledby="tools-title"
        className="mx-auto max-w-6xl scroll-mt-4 px-4 sm:px-6"
      >
        <h2 id="tools-title" className="text-2xl font-bold tracking-tight text-ink">
          Tools
        </h2>
        <p className="mt-1 mb-6 text-muted">More tools are on the way.</p>
        <ToolGrid />
      </section>
    </>
  );
}
