import type { Metadata } from 'next';
import Link from 'next/link';
import { Faq } from '@/components/Faq';
import { AiBadge } from '@/components/AiBadge';
import { HomeDropZone } from '@/components/HomeDropZone';
import { JsonLd } from '@/components/JsonLd';
import { FEATURES, HOME_FAQ, PRIVACY_LINE, RULES_AND_AI, STEPS } from '@/components/home/content';
import type { FeatureId } from '@/components/home/content';
import { HeroCards } from '@/components/home/HeroCards';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/Icon';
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

const ICONS: Record<FeatureId, IconName> = {
  fix: 'wand',
  ai: 'sparkle',
  translate: 'translate',
  files: 'files',
};

const H2 = 'section-title';

export default function HomePage() {
  return (
    <>
      <JsonLd data={organizationJsonLd()} />
      <JsonLd data={websiteJsonLd()} />
      <JsonLd data={siteAppJsonLd()} />
      <JsonLd data={faqJsonLd(HOME_FAQ)} />

      <section
        aria-labelledby="hero-title"
        data-testid="hero"
        className="relative pt-2 xl:min-h-[640px] xl:pt-6"
      >
        <div className="hero-glow" aria-hidden="true" />
        <div className="relative z-10 mx-auto max-w-[560px] text-center xl:max-w-[520px]">
          <p className="eyebrow">
            <AiBadge /> AI PowerPoint editor
          </p>
          <h1
            id="hero-title"
            className="mt-5 text-[34px] leading-[1.08] font-extrabold tracking-tight text-balance text-ink sm:text-[46px]"
          >
            The <span className="offer-text">AI editor</span> for PowerPoint decks
          </h1>
          <p className="lead mx-auto mt-4 max-w-[44ch]">
            Drop a messy deck, get it back clean and still editable.
          </p>
          <div className="mt-7 text-left">
            <SlideyBar />
          </div>
          <div className="mt-4 text-left">
            <HomeDropZone />
          </div>
        </div>
        <HeroCards />
      </section>

      <section aria-labelledby="what-title" className="reveal mt-16">
        <h2 id="what-title" className={H2}>
          What it does
        </h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2" data-testid="features">
          {FEATURES.map((f) => (
            <li key={f.id}>
              <Link
                href={f.href}
                data-testid={`feature-${f.id}`}
                className="card card-link flex h-full gap-4 p-5"
              >
                <span className="icon-tile">
                  <Icon name={ICONS[f.id]} className="h-6 w-6" />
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
        <p className="mt-4 text-sm">
          <Link href="/tools" className="text-link inline-flex items-center gap-1">
            See all tools <Icon name="arrow" className="h-4 w-4" />
          </Link>
        </p>
      </section>

      <section aria-labelledby="how-title" className="reveal mt-16">
        <h2 id="how-title" className={H2}>
          How it works
        </h2>
        <ol className="mt-4 grid gap-3 sm:grid-cols-3" data-testid="steps">
          {STEPS.map((s, i) => (
            <li key={s.title} className="card p-5">
              <span
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-brand-soft text-sm font-bold text-brand-text"
                aria-hidden="true"
              >
                {i + 1}
              </span>
              <p className="mt-3 font-semibold text-ink">{s.title}</p>
              <p className="text-sm text-muted">{s.line}</p>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-sm text-muted">{RULES_AND_AI}</p>
        <p className="mt-1 flex items-start gap-1.5 text-sm text-muted">
          <Icon name="shield" className="mt-0.5 h-4 w-4 shrink-0 text-fixed" strokeWidth={2} />
          {PRIVACY_LINE}
        </p>
      </section>

      <div className="reveal mt-16">
        <PricingStrip />
      </div>

      <section aria-labelledby="faq-title" className="reveal mt-16">
        <h2 id="faq-title" className={H2}>
          Questions
        </h2>
        <Faq items={HOME_FAQ} testId="home-faq" />
      </section>
    </>
  );
}
