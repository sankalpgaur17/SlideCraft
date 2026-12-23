import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import sitemap from '@/app/sitemap';
import FactsPage from '@/app/facts/page';
import { ComparePage } from '@/components/guides/ComparePage';
import { GuidePage } from '@/components/guides/GuidePage';
import { COMPARISONS, comparisonsFor } from '@/content/compare';
import { compareMeta, comparePath } from '@/components/guides/ComparePage';
import { FACTS_LANGS, FactsTranslated, factsMeta } from '@/components/guides/FactsTranslated';
import { FACTS_TEXT } from '@/content/facts-i18n';
import { LANGS, langPath, OTHER_LANGS, type Lang } from '@/content/langs';
import { FACTS_FAQ, priceRows, TRANSLATE_LANGUAGES } from '@/content/facts';
import { GUIDES, guideBySlug, guidePath, guidesFor, type Guide, versions } from '@/content/guides';
import { llmsFullTxt, llmsTxt } from '@/lib/llms';
import { PERIODS, PLANS, PRICING, formatPrice } from '@/lib/pricing';
import { SITE_URL } from '@/lib/seo';
import { LIVE_TOOLS } from '@/lib/tools';

const EN = guidesFor('en');
const HI = guidesFor('hi');
const CORE = [
  'compress-pptx-file',
  'merge-ppt-files',
  'split-powerpoint-presentation',
  'pdf-to-powerpoint',
  'fix-fonts-in-powerpoint',
  'make-powerpoint-look-professional',
  'translate-powerpoint',
  'remove-metadata-from-powerpoint',
];
const NEW_LANGS = ['fr', 'de', 'es', 'zh', 'ja', 'it'] as const;
const CJK: readonly Lang[] = ['zh', 'ja'];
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
    for (const list of LANGS.map((l) => guidesFor(l))) {
      for (const key of ['slug', 'title', 'description'] as const) {
        const values = list.map((g) => g[key]);
        expect(new Set(values).size, key).toBe(values.length);
      }
    }
  });

  it('keeps titles and descriptions to search-result lengths', () => {
    for (const g of GUIDES) {
      const cjk = CJK.includes(g.lang);
      expect(g.title.length, g.slug).toBeLessThanOrEqual(cjk ? 45 : 75);
      expect(g.title.length, g.slug).toBeGreaterThanOrEqual(cjk ? 10 : 15);
      expect(g.description.length, g.slug).toBeGreaterThanOrEqual(cjk ? 30 : 70);
      expect(g.description.length, g.slug).toBeLessThanOrEqual(cjk ? 130 : 190);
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
    for (const g of HI)
      expect(
        versions(g).some((x) => x.lang === 'en'),
        g.slug,
      ).toBe(true);
  });

  it('has the 8 core guides in each new language, paired with English', () => {
    for (const l of NEW_LANGS) {
      const list = guidesFor(l);
      expect(list.map((g) => g.slug).sort(), l).toEqual([...CORE].sort());
      for (const g of list) {
        const en = versions(g).find((x) => x.lang === 'en');
        expect(en, `${l} ${g.slug} has an English version`).toBeDefined();
        expect(g.qa?.length ?? 0, `${l} ${g.slug} qa`).toBeGreaterThanOrEqual(1);
        expect(g.tool, `${l} ${g.slug} tool`).toBe(en?.tool);
      }
    }
  });

  it('has questions with direct answers in every English guide (AEO)', () => {
    for (const g of EN) {
      expect(g.qa?.length ?? 0, g.slug).toBeGreaterThanOrEqual(2);
      for (const x of g.qa ?? []) {
        expect(x.q.endsWith('?'), `${g.slug}: ${x.q}`).toBe(true);
        const n = x.a.split(/\s+/).length;
        expect(n, `${g.slug}: ${x.q}`).toBeGreaterThanOrEqual(35);
        expect(n, `${g.slug}: ${x.q}`).toBeLessThanOrEqual(62);
      }
      const first = g.answer.split(/(?<=\.)\s+/)[0] ?? '';
      expect(first.split(/\s+/).length, `${g.slug} first sentence`).toBeLessThanOrEqual(60);
    }
  });

  it('puts the question headings and FAQ text on the page exactly as in the FAQPage JSON-LD', () => {
    for (const g of GUIDES) {
      const html = renderToStaticMarkup(createElement(GuidePage, { guide: g }));
      const faq = jsonLd(html).find((x) => x['@type'] === 'FAQPage') as unknown as {
        mainEntity: { name: string; acceptedAnswer: { text: string } }[];
      };
      expect(faq.mainEntity.length, g.slug).toBe(g.faq.length);
      for (const [i, f] of g.faq.entries()) {
        expect(faq.mainEntity[i]?.name).toBe(f.q);
        expect(faq.mainEntity[i]?.acceptedAnswer.text).toBe(f.a);
        expect(html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"')).toContain(
          f.q.replace(/&/g, '&amp;'),
        );
      }
      for (const x of g.qa ?? []) expect(html).toContain(x.q.replace(/'/g, '&#x27;'));
    }
  });

  it('renders each guide with the right language and links to its other versions', () => {
    for (const g of GUIDES) {
      const html = renderToStaticMarkup(createElement(GuidePage, { guide: g }));
      if (g.lang !== 'en' && g.lang !== 'hi') expect(html).toContain('data-testid="tool-english"');
      for (const v of versions(g)) expect(html).toContain(`href="${guidePath(v)}"`);
      const ld = html.match(/"inLanguage":"([^"]+)"/);
      expect(ld?.[1], g.slug).toBe(g.lang);
    }
  });

  it('every tool that has a guide is covered by at least one guide', () => {
    for (const slug of [
      'compress',
      'merge',
      'split',
      'extract',
      'pdf-to-ppt',
      'clean-file',
      'ppt-to-markdown',
      'tables-to-excel',
      'add-logo-watermark',
    ]) {
      expect(
        EN.some((g) => g.tool === slug),
        slug,
      ).toBe(true);
    }
  });

  it('never uses a long dash', () => {
    expect(LONG_DASH.test(JSON.stringify([GUIDES, COMPARISONS, FACTS_FAQ, FACTS_TEXT]))).toBe(
      false,
    );
    expect(/[\u2015]/.test(JSON.stringify([GUIDES, COMPARISONS, FACTS_TEXT]))).toBe(false);
    expect(LONG_DASH.test(llmsFullTxt())).toBe(false);
  });

  it('never repeats the owner email in guide or comparison content', () => {
    expect(JSON.stringify([GUIDES, COMPARISONS, FACTS_TEXT])).not.toMatch(/@gmail\./);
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
  it('has about six fair English pages and two in each new language, unique per language', () => {
    expect(comparisonsFor('en').length).toBeGreaterThanOrEqual(6);
    for (const l of NEW_LANGS) expect(comparisonsFor(l).length, l).toBe(2);
    for (const l of LANGS) {
      const list = comparisonsFor(l);
      expect(new Set(list.map((c) => c.slug)).size).toBe(list.length);
      expect(new Set(list.map((c) => c.title)).size).toBe(list.length);
    }
    for (const c of COMPARISONS) {
      const cjk = CJK.includes(c.lang ?? 'en');
      expect(c.description.length, c.slug).toBeGreaterThanOrEqual(cjk ? 30 : 70);
      expect(c.description.length, c.slug).toBeLessThanOrEqual(cjk ? 130 : 200);
      expect(c.chooseOther.length, c.slug).toBeGreaterThan(0);
      expect(c.chooseUs.length, c.slug).toBeGreaterThan(0);
    }
  });

  it('links only to guides and tools that exist, and renders valid JSON-LD', () => {
    const live = new Set(LIVE_TOOLS.map((t) => t.slug));
    for (const c of COMPARISONS) {
      for (const g of c.guides)
        expect(guideBySlug(c.lang ?? 'en', g), `${c.lang} ${c.slug} -> ${g}`).toBeDefined();
      for (const t of c.tools) expect(live.has(t), `${c.slug} -> ${t}`).toBe(true);
      const types = jsonLd(renderToStaticMarkup(createElement(ComparePage, { item: c }))).map(
        (x) => x['@type'],
      );
      expect(types, c.slug).toEqual(['BreadcrumbList', 'Article', 'FAQPage']);
    }
  });

  it('has hreflang pairs among the language versions and x-default', () => {
    for (const c of COMPARISONS.filter(
      (x) => x.slug.includes('fixing-by-hand') || x.slug.startsWith('canva'),
    )) {
      const m = compareMeta(c) as { languages?: Record<string, string> };
      expect(m.languages?.[c.lang ?? 'en']).toBe(comparePath(c));
      expect(m.languages?.['x-default']).toBe(`/compare/${c.slug}`);
      expect(Object.keys(m.languages ?? {}).length).toBeGreaterThanOrEqual(7);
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

describe('translated facts pages', () => {
  it('covers the six new languages with pricing.json prices, the English note and a cannot-do list', () => {
    expect([...FACTS_LANGS].sort()).toEqual([...NEW_LANGS].sort());
    for (const l of FACTS_LANGS) {
      const html = renderToStaticMarkup(createElement(FactsTranslated, { lang: l }));
      expect(html, l).toContain(`lang="${l}"`);
      expect(html, l).toContain('data-testid="tool-english"');
      for (const plan of PLANS)
        for (const period of PERIODS)
          for (const c of ['INR', 'USD'] as const) {
            const p = PRICING.prices[c][plan][period];
            expect(html, `${l} ${plan} ${period} ${c}`).toContain(formatPrice(p.price, c));
            expect(html, `${l} ${plan} ${period} ${c} list`).toContain(formatPrice(p.list, c));
          }
      const types = jsonLd(html).map((x) => x['@type']);
      expect(types.sort(), l).toEqual([
        'BreadcrumbList',
        'FAQPage',
        'Organization',
        'WebApplication',
      ]);
      expect(html).toContain(`"inLanguage":"${l}"`);
      expect(FACTS_TEXT[l].cannot.length, l).toBeGreaterThanOrEqual(4);
      expect(FACTS_TEXT[l].faq.length, l).toBe(6);
      const m = factsMeta(l);
      expect(m.languages['en']).toBe('/facts');
      expect(m.languages[l]).toBe(`/${l}/facts`);
    }
  });

  it('has a unique title and description per language', () => {
    const t = FACTS_LANGS.map((l) => FACTS_TEXT[l].title);
    const d = FACTS_LANGS.map((l) => FACTS_TEXT[l].description);
    expect(new Set(t).size).toBe(t.length);
    expect(new Set(d).size).toBe(d.length);
  });
});

describe('discovery files', () => {
  const urls = sitemap().map((x) => x.url);

  it('sitemap lists every guide, comparison, the indexes and the facts page', () => {
    for (const g of GUIDES) expect(urls).toContain(`${SITE_URL}${guidePath(g)}`);
    for (const c of COMPARISONS) expect(urls).toContain(`${SITE_URL}${comparePath(c)}`);
    for (const p of ['/guides', '/hi/guides', '/compare', '/facts'])
      expect(urls).toContain(`${SITE_URL}${p}`);
    for (const l of NEW_LANGS)
      for (const p of ['/guides', '/compare', '/facts'])
        expect(urls, `${l}${p}`).toContain(`${SITE_URL}${langPath(l, p)}`);
    expect(new Set(urls).size).toBe(urls.length);
  });

  it('sitemap gives English and Hindi guides hreflang alternates', () => {
    const entry = sitemap().find((x) => x.url === `${SITE_URL}/guides/compress-pptx-file`);
    const langs = (entry?.alternates?.languages ?? {}) as Record<string, string>;
    expect(langs['hi']).toBe(`${SITE_URL}/hi/guides/compress-pptx-file`);
    expect(langs['en']).toBe(`${SITE_URL}/guides/compress-pptx-file`);
  });

  it('sitemap gives the translate guide in all eight languages alternates and an x-default', () => {
    const entry = sitemap().find((x) => x.url === `${SITE_URL}/de/guides/translate-powerpoint`);
    const langs = (entry?.alternates?.languages ?? {}) as Record<string, string>;
    for (const l of LANGS) expect(langs[l], l).toBeDefined();
    expect(langs['x-default']).toBe(`${SITE_URL}/guides/translate-powerpoint-to-hindi`);
  });

  it('llms.txt has a section for each other language', () => {
    const short = llmsTxt();
    for (const l of OTHER_LANGS) expect(short).toContain(`(${l}). The tool itself is in English.`);
  });

  it('llms.txt and llms-full.txt list guides, comparisons and facts', () => {
    const short = llmsTxt();
    const full = llmsFullTxt();
    expect(short).toContain(`${SITE_URL}/facts`);
    for (const g of GUIDES) expect(short).toContain(`${SITE_URL}${guidePath(g)}`);
    for (const c of comparisonsFor('en')) expect(short).toContain(`${SITE_URL}/compare/${c.slug}`);
    expect(full).toContain('## Prices');
    for (const g of EN) expect(full).toContain(g.answer);
  });
});
