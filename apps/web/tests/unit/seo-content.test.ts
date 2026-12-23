import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import sitemap from '@/app/sitemap';
import FactsPage from '@/app/facts/page';
import { ComparePage } from '@/components/guides/ComparePage';
import { GuidePage } from '@/components/guides/GuidePage';
import { COMPARISONS } from '@/content/compare';
import { FACTS_FAQ, priceRows, TRANSLATE_LANGUAGES } from '@/content/facts';
import {
  counterpart,
  GUIDES,
  guideBySlug,
  guidePath,
  guidesFor,
  type Guide,
} from '@/content/guides';
import { llmsFullTxt, llmsTxt } from '@/lib/llms';
import { PERIODS, PLANS, PRICING, formatPrice } from '@/lib/pricing';
import { SITE_URL } from '@/lib/seo';
import { LIVE_TOOLS } from '@/lib/tools';

const EN = guidesFor('en');
const HI = guidesFor('hi');
const LONG_DASH = /[\u2013\u2014]/;

const words = (g: Guide): number =>
  [
    g.answer,
    ...g.why,
    ...g.steps,
    ...(g.check ?? []),
    ...g.problems.flatMap((p) => [p.problem, p.fix]),
    ...g.faq.flatMap((f) => [f.q, f.a]),
  ]
    .join(' ')
    .split(/\s+/)
    .filter(Boolean).length;

const jsonLd = (html: string): { '@type': string }[] =>
  [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(
    (m) => JSON.parse((m[1] ?? '').replace(/\\u003c/g, '<')) as { '@type': string },
  );

describe('guides', () => {
  it('has about 20 English guides and some Hindi ones', () => {
    expect(EN.length).toBeGreaterThanOrEqual(20);
    expect(HI.length).toBeGreaterThanOrEqual(3);
  });

  it('has a unique slug, title and description per language', () => {
    for (const list of [EN, HI]) {
      for (const key of ['slug', 'title', 'description'] as const) {
        const values = list.map((g) => g[key]);
        expect(new Set(values).size, key).toBe(values.length);
      }
    }
  });

  it('keeps titles and descriptions to search-result lengths', () => {
    for (const g of GUIDES) {
      expect(g.title.length, g.slug).toBeLessThanOrEqual(70);
      expect(g.title.length, g.slug).toBeGreaterThanOrEqual(15);
      expect(g.description.length, g.slug).toBeGreaterThanOrEqual(70);
      expect(g.description.length, g.slug).toBeLessThanOrEqual(180);
    }
  });

  it('is 400 to 700 words each in English (including the check list)', () => {
    for (const g of EN) {
      expect(words(g), g.slug).toBeGreaterThanOrEqual(400);
      expect(words(g), g.slug).toBeLessThanOrEqual(700);
    }
  });

  it('has a two-sentence direct answer, numbered steps, problems and 3 to 5 questions', () => {
    for (const g of EN) {
      const sentences = g.answer.split(/(?<=\.)\s+/).filter(Boolean);
      expect(sentences.length, g.slug).toBe(2);
      expect(g.steps.length, g.slug).toBeGreaterThanOrEqual(4);
      expect(g.problems.length, g.slug).toBeGreaterThanOrEqual(3);
      expect(g.faq.length, g.slug).toBeGreaterThanOrEqual(3);
      expect(g.faq.length, g.slug).toBeLessThanOrEqual(5);
    }
  });

  it('links only to guides and tools that exist', () => {
    const live = new Set(LIVE_TOOLS.map((t) => t.slug));
    for (const g of GUIDES) {
      expect(live.has(g.tool), `${g.slug} tool ${g.tool}`).toBe(true);
      for (const r of g.related) {
        expect(guideBySlug(g.lang, r), `${g.slug} -> ${r}`).toBeDefined();
        expect(r).not.toBe(g.slug);
      }
    }
  });

  it('pairs every Hindi guide with an English one for hreflang', () => {
    for (const g of HI) expect(counterpart(g)?.lang, g.slug).toBe('en');
  });

  it('every tool that has a guide is covered by at least one guide', () => {
    for (const slug of ['compress', 'merge', 'split', 'extract', 'pdf-to-ppt', 'clean-file']) {
      expect(
        EN.some((g) => g.tool === slug),
        slug,
      ).toBe(true);
    }
  });

  it('never uses a long dash', () => {
    expect(LONG_DASH.test(JSON.stringify([GUIDES, COMPARISONS, FACTS_FAQ]))).toBe(false);
    expect(LONG_DASH.test(llmsFullTxt())).toBe(false);
  });

  it('never repeats the owner email in guide or comparison content', () => {
    expect(JSON.stringify([GUIDES, COMPARISONS])).not.toMatch(/@gmail\./);
  });

  it('renders each guide with valid JSON-LD (breadcrumb, article, how-to, FAQ) and no ratings', () => {
    for (const g of GUIDES) {
      const html = renderToStaticMarkup(createElement(GuidePage, { guide: g }));
      const types = jsonLd(html).map((x) => x['@type']);
      expect(types, g.slug).toEqual(['BreadcrumbList', 'Article', 'HowTo', 'FAQPage']);
      expect(html).not.toMatch(/aggregateRating|"review"/);
      expect(html).toContain(`lang="${g.lang}"`);
      expect(html).toContain('data-testid="guide-cta"');
    }
  });
});

describe('comparisons', () => {
  it('has about six fair pages with unique slugs and titles', () => {
    expect(COMPARISONS.length).toBeGreaterThanOrEqual(6);
    expect(new Set(COMPARISONS.map((c) => c.slug)).size).toBe(COMPARISONS.length);
    expect(new Set(COMPARISONS.map((c) => c.title)).size).toBe(COMPARISONS.length);
    for (const c of COMPARISONS) {
      expect(c.description.length, c.slug).toBeGreaterThanOrEqual(70);
      expect(c.description.length, c.slug).toBeLessThanOrEqual(180);
      expect(c.chooseOther.length, c.slug).toBeGreaterThan(0);
      expect(c.chooseUs.length, c.slug).toBeGreaterThan(0);
    }
  });

  it('links only to guides and tools that exist, and renders valid JSON-LD', () => {
    const live = new Set(LIVE_TOOLS.map((t) => t.slug));
    for (const c of COMPARISONS) {
      for (const g of c.guides) expect(guideBySlug('en', g), `${c.slug} -> ${g}`).toBeDefined();
      for (const t of c.tools) expect(live.has(t), `${c.slug} -> ${t}`).toBe(true);
      const types = jsonLd(renderToStaticMarkup(createElement(ComparePage, { item: c }))).map(
        (x) => x['@type'],
      );
      expect(types, c.slug).toEqual(['BreadcrumbList', 'Article', 'FAQPage']);
    }
  });
});

describe('facts page', () => {
  const html = renderToStaticMarkup(createElement(FactsPage));

  it('shows the prices of pricing.json, launch and list, in both currencies', () => {
    const rows = priceRows();
    expect(rows).toHaveLength(PLANS.length * PERIODS.length);
    for (const plan of PLANS) {
      for (const period of PERIODS) {
        for (const c of ['INR', 'USD'] as const) {
          const p = PRICING.prices[c][plan][period];
          expect(html).toContain(formatPrice(p.price, c));
          expect(html).toContain(formatPrice(p.list, c));
        }
      }
    }
  });

  it('carries WebApplication offers equal to pricing.json, Organization and FAQPage', () => {
    const ld = jsonLd(html);
    expect(ld.map((x) => x['@type']).sort()).toEqual(
      ['BreadcrumbList', 'FAQPage', 'Organization', 'WebApplication'].sort(),
    );
    const app = ld.find((x) => x['@type'] === 'WebApplication') as unknown as {
      offers: { price: string; priceCurrency: string; name: string }[];
    };
    for (const plan of PLANS) {
      for (const period of PERIODS) {
        for (const c of ['INR', 'USD'] as const) {
          const name = `${plan === 'max' ? 'Max' : 'Premium'} ${period} pass`;
          const o = app.offers.find((x) => x.name === name && x.priceCurrency === c);
          expect(o?.price, `${name} ${c}`).toBe(String(PRICING.prices[c][plan][period].price));
        }
      }
    }
  });

  it('lists every live tool and every translation language', () => {
    for (const t of LIVE_TOOLS) expect(html).toContain(`/tools/${t.slug}`);
    for (const l of TRANSLATE_LANGUAGES) expect(html).toContain(l);
  });
});

describe('discovery files', () => {
  const urls = sitemap().map((x) => x.url);

  it('sitemap lists every guide, comparison, the indexes and the facts page', () => {
    for (const g of GUIDES) expect(urls).toContain(`${SITE_URL}${guidePath(g)}`);
    for (const c of COMPARISONS) expect(urls).toContain(`${SITE_URL}/compare/${c.slug}`);
    for (const p of ['/guides', '/hi/guides', '/compare', '/facts'])
      expect(urls).toContain(`${SITE_URL}${p}`);
    expect(new Set(urls).size).toBe(urls.length);
  });

  it('sitemap gives English and Hindi guides hreflang alternates', () => {
    const entry = sitemap().find((x) => x.url === `${SITE_URL}/guides/compress-pptx-file`);
    const langs = (entry?.alternates?.languages ?? {}) as Record<string, string>;
    expect(langs['hi']).toBe(`${SITE_URL}/hi/guides/compress-pptx-file`);
    expect(langs['en']).toBe(`${SITE_URL}/guides/compress-pptx-file`);
  });

  it('llms.txt and llms-full.txt list guides, comparisons and facts', () => {
    const short = llmsTxt();
    const full = llmsFullTxt();
    expect(short).toContain(`${SITE_URL}/facts`);
    for (const g of GUIDES) expect(short).toContain(`${SITE_URL}${guidePath(g)}`);
    for (const c of COMPARISONS) expect(short).toContain(`${SITE_URL}/compare/${c.slug}`);
    expect(full).toContain('## Prices');
    for (const g of EN) expect(full).toContain(g.answer);
  });
});
