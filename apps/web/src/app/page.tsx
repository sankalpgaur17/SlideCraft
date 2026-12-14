import type { Metadata } from 'next';
import Link from 'next/link';
import { Faq } from '@/components/Faq';
import type { ReactNode } from 'react';
import { AiBadge } from '@/components/AiBadge';
import { HomeDropZone } from '@/components/HomeDropZone';
import { JsonLd } from '@/components/JsonLd';
import { FEATURES, HOME_FAQ, PRIVACY_LINE, RULES_AND_AI, STEPS } from '@/components/home/content';
import type { FeatureId } from '@/components/home/content';
import { HeroArt } from '@/components/home/HeroArt';
import { PricingStrip } from '@/components/home/PricingStrip';
import { SlideyBar } from '@/components/home/SlideyBar';
import {
  faqJsonLd,
  organizationJsonLd,
  pageMetadata,
  SITE_DESCRIPTION,
  SITE_TITLE,
  siteAppJsonLd,
  websiteJsonLd,
} from '@/lib/seo';

export const metadata: Metadata = pageMetadata({
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  path: '/',
});

const icon = (d: ReactNode) => (
  <svg
    viewBox="0 0 24 24"
    className="h-6 w-6"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {d}
  </svg>
);

const ICONS: Record<FeatureId, ReactNode> = {
  // a magic wand
  fix: icon(<path d="M4 20 15 9m2-5v2m0 4v2m-4-4h2m4 0h2M14 10l-1-1" />),
  // a sparkle
  ai: icon(
    <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" />,
  ),
  // letters in two scripts
  translate: icon(
    <path d="M4 5h9M8.5 3v2m3 0c-1 4-4 7-7 8m2-4c1 2 3 3.5 5 4M13 21l4-9 4 9m-6.5-3h5" />,
  ),
  // stacked files
  files: icon(
    <path d="M8 3h7l4 4v11a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm7 0v4h4M4 7v13a1 1 0 0 0 1 1h10" />,
  ),
};

const H2 = 'text-xl font-semibold tracking-tight text-ink';

export default function HomePage() {
  return (
    <>
      <JsonLd data={organizationJsonLd()} />
      <JsonLd data={websiteJsonLd()} />
      <JsonLd data={siteAppJsonLd()} />
      <JsonLd data={faqJsonLd(HOME_FAQ)} />

      <section aria-labelledby="hero-title" data-testid="hero">
        <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-sm font-medium text-ink">
          <AiBadge /> AI PowerPoint editor
        </p>
        <h1
          id="hero-title"
          className="mt-4 text-[32px] leading-[1.1] font-extrabold tracking-tight text-ink sm:text-[44px]"
        >
          The <span className="offer-text">AI editor</span> for PowerPoint decks
        </h1>
        <p className="mt-3 text-lg text-muted">
          Drop a messy deck, get it back clean and still editable.
        </p>
        <div className="mt-6 grid items-center gap-6 md:grid-cols-2">
          <HomeDropZone />
          <HeroArt className="mx-auto w-full max-w-[380px]" />
        </div>
      </section>

      <div className="mt-6">
        <SlideyBar />
      </div>

      <section aria-labelledby="what-title" className="mt-14">
        <h2 id="what-title" className={H2}>
          What it does
        </h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2" data-testid="features">
          {FEATURES.map((f) => (
            <li key={f.id}>
              <Link
                href={f.href}
                data-testid={`feature-${f.id}`}
                className="tilt flex h-full gap-4 rounded-2xl border border-line bg-surface p-4 hover:border-brand"
              >
                <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-text">
                  {ICONS[f.id]}
                </span>
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                    {f.title}
                    {f.ai && <AiBadge />}
                  </span>
                  <span className="mt-0.5 block text-sm text-muted">{f.line}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm">
          <Link
            href="/tools"
            className="font-medium text-brand-text underline-offset-2 hover:underline"
          >
            See all tools
          </Link>
        </p>
      </section>

      <section aria-labelledby="how-title" className="mt-14">
        <h2 id="how-title" className={H2}>
          How it works
        </h2>
        <ol className="mt-4 grid gap-3 sm:grid-cols-3" data-testid="steps">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-2xl border border-line bg-surface p-4">
              <span
                className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-brand text-sm font-bold text-on-brand"
                aria-hidden="true"
              >
                {i + 1}
              </span>
              <p className="mt-2 font-semibold text-ink">{s.title}</p>
              <p className="text-sm text-muted">{s.line}</p>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-sm text-muted">{RULES_AND_AI}</p>
        <p className="mt-1 flex items-start gap-1.5 text-sm text-muted">
          <svg
            viewBox="0 0 24 24"
            className="mt-0.5 h-4 w-4 shrink-0 text-fixed"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z" />
          </svg>
          {PRIVACY_LINE}
        </p>
      </section>

      <div className="mt-14">
        <PricingStrip />
      </div>

      <section aria-labelledby="faq-title" className="mt-14">
        <h2 id="faq-title" className={H2}>
          Questions
        </h2>
        <Faq items={HOME_FAQ} testId="home-faq" />
      </section>
    </>
  );
}
