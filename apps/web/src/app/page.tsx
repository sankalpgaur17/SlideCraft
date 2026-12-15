import type { Metadata } from 'next';
import Link from 'next/link';
import { Faq } from '@/components/Faq';
import { AiBadge } from '@/components/AiBadge';
import { HomeDropZone } from '@/components/HomeDropZone';
import { JsonLd } from '@/components/JsonLd';
import { FEATURES, HOME_FAQ, PRIVACY_LINE, RULES_AND_AI, STEPS } from '@/components/home/content';
import { BeforeAfter } from '@/components/home/BeforeAfter';
import { Icon } from '@/components/Icon';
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

const SECTION = 'reveal mt-[72px] sm:mt-24';

/** A proof-style number and label on a hairline, above a section's H2. */
function Rule({ n, label }: { n: string; label: string }) {
  return (
    <p className="section-rule" aria-hidden="true">
      <b>{n}</b>
      {label}
    </p>
  );
}

/** The hand-drawn highlighter stroke behind the key words of the H1 (draws in once). */
function Marker({ children }: { children: string }) {
  return (
    <span className="marker" data-testid="hero-marker">
      <svg viewBox="0 0 200 30" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <path
          d="M3 19 C 46 12, 118 24, 197 14"
          pathLength={1}
          fill="none"
          strokeWidth="22"
          strokeLinecap="round"
        />
      </svg>
      {children}
    </span>
  );
}

export default function HomePage() {
  return (
    <>
      <JsonLd data={organizationJsonLd()} />
      <JsonLd data={websiteJsonLd()} />
      <JsonLd data={siteAppJsonLd()} />
      <JsonLd data={faqJsonLd(HOME_FAQ)} />

      <section aria-labelledby="hero-title" data-testid="hero" className="hero-wide pt-2">
        <div className="grid items-start gap-10 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] xl:gap-12">
          <div className="max-w-[560px]">
            <p className="eyebrow">
              AI PowerPoint editor <AiBadge />
            </p>
            <h1
              id="hero-title"
              className="font-display mt-4 text-[40px] leading-[1.04] font-medium tracking-[-0.02em] text-balance text-ink sm:text-[54px]"
            >
              The <Marker>AI editor</Marker> for PowerPoint decks
            </h1>
            <p className="lead mt-5 max-w-[42ch]">
              Drop a messy deck, get it back clean and still editable.
            </p>
            <div className="mt-8">
              <SlideyBar />
            </div>
            <div className="mt-4">
              <HomeDropZone />
            </div>
          </div>
          <div className="xl:pt-2">
            <BeforeAfter />
          </div>
        </div>
      </section>

      <section aria-labelledby="what-title" className={SECTION}>
        <Rule n="01" label="Tools" />
        <h2 id="what-title" className="section-title mt-4">
          What it does
        </h2>
        <ul className="mt-8 grid gap-x-10 sm:grid-cols-2" data-testid="features">
          {FEATURES.map((f) => (
            <li key={f.id} className="border-t border-line">
              <Link
                href={f.href}
                data-testid={`feature-${f.id}`}
                className="group flex h-full items-start justify-between gap-4 py-5"
              >
                <span className="min-w-0">
                  <span className="font-display flex flex-wrap items-center gap-2 text-xl font-medium text-ink group-hover:text-brand-text">
                    {f.title}
                    {f.ai && <AiBadge />}
                  </span>
                  <span className="mt-1 block text-muted">{f.line}</span>
                </span>
                <Icon
                  name="arrow"
                  className="mt-1.5 h-5 w-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-brand-text"
                />
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm">
          <Link href="/tools" className="text-link">
            See all tools
          </Link>
        </p>
      </section>

      <section aria-labelledby="how-title" className={SECTION}>
        <Rule n="02" label="Process" />
        <h2 id="how-title" className="section-title mt-4">
          How it works
        </h2>
        <ol className="mt-8 grid gap-8 sm:grid-cols-3 sm:gap-10" data-testid="steps">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <span
                className="font-display text-[44px] leading-none font-normal text-accent italic"
                aria-hidden="true"
              >
                {i + 1}
              </span>
              <p className="mt-3 font-semibold text-ink">{s.title}</p>
              <p className="mt-0.5 text-muted">{s.line}</p>
            </li>
          ))}
        </ol>
        <div className="mt-10 grid gap-2 border-t border-line pt-5 text-sm text-muted">
          <p>{RULES_AND_AI}</p>
          <p className="flex items-start gap-1.5">
            <Icon name="shield" className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
            {PRIVACY_LINE}
          </p>
        </div>
      </section>

      <div className={SECTION}>
        <Rule n="03" label="Pricing" />
        <div className="mt-4">
          <PricingStrip />
        </div>
      </div>

      <section aria-labelledby="faq-title" className={SECTION}>
        <Rule n="04" label="FAQ" />
        <h2 id="faq-title" className="section-title mt-4">
          Questions
        </h2>
        <Faq items={HOME_FAQ} testId="home-faq" />
      </section>
    </>
  );
}
