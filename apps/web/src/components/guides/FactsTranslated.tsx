import Link from 'next/link';
import { JsonLd } from '@/components/JsonLd';
import { PageHeader } from '@/components/PageHeader';
import { PlanChip } from '@/components/PlanChip';
import { factsJsonLd, factsOrganizationJsonLd, priceRows, toolsByPlan } from '@/content/facts';
import { FACTS_TEXT } from '@/content/facts-i18n';
import { LANG_INFO, langPath, LANGS, type Lang } from '@/content/langs';
import { SUPPORT_EMAIL } from '@/lib/contact';
import { PLAN_LABEL, PRICING, type Period } from '@/lib/pricing';
import { breadcrumbJsonLd, faqJsonLd, pageMetadata, SITE_URL } from '@/lib/seo';
import { toolHref } from '@/lib/tools';
import { UI } from './labels';

type T = Exclude<Lang, 'en' | 'hi'>;
export const FACTS_LANGS = LANGS.filter((l): l is T => l !== 'en' && l !== 'hi');

export function factsMeta(lang: T) {
  const t = FACTS_TEXT[lang];
  const languages: Record<string, string> = { en: '/facts', 'x-default': '/facts' };
  for (const l of FACTS_LANGS) languages[l] = langPath(l, '/facts');
  return {
    title: `${t.title} | SlideDeck`,
    description: t.description,
    path: langPath(lang, '/facts'),
    locale: LANG_INFO[lang].locale,
    languages,
  };
}

export const factsMetadata = (lang: T) => pageMetadata(factsMeta(lang));

const List = ({ items }: { items: readonly string[] }) => (
  <ul className="mt-4 max-w-[70ch] list-disc space-y-2 pl-5 text-muted">
    {items.map((i) => (
      <li key={i}>{i}</li>
    ))}
  </ul>
);

export function FactsTranslated({ lang }: { lang: T }) {
  const t = FACTS_TEXT[lang];
  const ui = UI[lang];
  const rows = priceRows();
  const periodKeys: Period[] = ['day', 'month', 'year'];
  const groups = [
    ['free', t.groups.free],
    ['premium', t.groups.premium],
    ['max', t.groups.max],
  ] as const;
  const L = t.labels;
  const summary: [string, string][] = [
    [L.name, 'SlideDeck'],
    [L.category, t.values.category],
    [L.website, SITE_URL],
    [L.works, t.values.works],
    [L.signup, t.values.signup],
    [L.output, t.values.output],
    [L.ui, t.values.ui],
    [L.translate, t.languageNames],
    [L.limit, t.values.limit(150)],
    [L.merge, t.values.merge],
    [L.pdf, t.values.pdf],
    [L.currencies, t.values.currencies],
    [L.support, SUPPORT_EMAIL],
  ];
  return (
    <article data-testid="facts" lang={lang}>
      <JsonLd data={{ ...factsJsonLd(), inLanguage: lang, description: t.lead }} />
      <JsonLd data={factsOrganizationJsonLd()} />
      <JsonLd data={{ ...faqJsonLd(t.faq), inLanguage: lang }} />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: ui.home, path: '/' },
          { name: ui.facts, path: langPath(lang, '/facts') },
        ])}
      />
      <PageHeader eyebrow={t.eyebrow} title={t.h1} lead={t.lead} />
      <p className="mt-4 max-w-[70ch] text-sm text-muted" data-testid="tool-english">
        {t.englishNote}{' '}
        <Link href="/tools" className="text-link" hrefLang="en" lang="en">
          {t.englishLink}
        </Link>
      </p>

      <section aria-labelledby="f-summary" className="mt-12">
        <h2 id="f-summary" className="section-title">
          {t.summaryH}
        </h2>
        <dl className="mt-5 divide-y divide-line border-y border-line text-sm">
          {summary.map(([k, v]) => (
            <div key={k} className="grid gap-1 py-3 sm:grid-cols-[12rem_1fr] sm:gap-6">
              <dt className="font-medium text-ink">{k}</dt>
              <dd className="text-muted [overflow-wrap:anywhere]">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="f-who" className="mt-12">
        <h2 id="f-who" className="section-title">
          {t.whoH}
        </h2>
        <List items={t.who} />
      </section>

      <section aria-labelledby="f-does" className="mt-12">
        <h2 id="f-does" className="section-title">
          {t.doesH}
        </h2>
        <List items={t.does} />
        <h2 className="section-title mt-10">{t.cannotH}</h2>
        <List items={t.cannot} />
      </section>

      <section aria-labelledby="f-tools" className="mt-12">
        <h2 id="f-tools" className="section-title">
          {t.toolsH}
        </h2>
        {groups.map(([plan, label]) => (
          <div key={plan} className="mt-6">
            <h3 className="flex items-center gap-2 font-medium text-ink">
              {label}
              <PlanChip plan={plan} />
            </h3>
            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
              {toolsByPlan(plan).map((tool) => (
                <li key={tool.slug}>
                  <Link href={toolHref(tool)} className="text-link" hrefLang="en">
                    {tool.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      <section aria-labelledby="f-prices" className="mt-12">
        <h2 id="f-prices" className="section-title">
          {t.pricesH}
        </h2>
        <p className="mt-3 max-w-[70ch] text-muted">
          {t.priceIntro(PRICING.devices, PRICING.aiWindowHours)}
        </p>
        <div className="mt-5 overflow-x-auto">
          <table
            className="w-full min-w-[34rem] border-collapse text-left text-sm"
            data-testid="facts-prices"
          >
            <caption className="sr-only">{t.tableCaption}</caption>
            <thead>
              <tr className="border-b border-line-strong">
                {t.heads.map((h, i) => (
                  <th
                    key={h}
                    scope="col"
                    className={`py-2 font-semibold text-ink ${i < 4 ? 'pr-4' : ''}`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const p = periodKeys[i % 3] as Period;
                return (
                  <tr key={r.plan + r.period} className="border-b border-line">
                    <th scope="row" className="py-3 pr-4 font-medium text-ink">
                      {PLAN_LABEL[r.plan]} {t.periods[p]} ({t.spans[p]})
                    </th>
                    <td className="py-3 pr-4 text-muted">{r.inr}</td>
                    <td className="py-3 pr-4 text-muted">{r.inrList}</td>
                    <td className="py-3 pr-4 text-muted">{r.usd}</td>
                    <td className="py-3 text-muted">{r.usdList}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-muted">
          <Link href="/pricing" className="text-link" hrefLang="en">
            {t.pricingLink}
          </Link>
        </p>
      </section>

      <section aria-labelledby="f-privacy" className="mt-12">
        <h2 id="f-privacy" className="section-title">
          {t.privacyH}
        </h2>
        <List items={t.privacy} />
      </section>

      <section aria-labelledby="f-faq" className="mt-12">
        <h2 id="f-faq" className="section-title">
          {t.faqH}
        </h2>
        <dl className="mt-5 divide-y divide-line border-y border-line">
          {t.faq.map((f) => (
            <div key={f.q} className="py-4">
              <dt className="font-medium text-ink">{f.q}</dt>
              <dd className="mt-1 max-w-[68ch] text-muted">{f.a}</dd>
            </div>
          ))}
        </dl>
      </section>

      <p className="mt-10 text-sm text-muted">
        <Link href={langPath(lang, '/guides')} className="text-link">
          {ui.guides}
        </Link>
        {' | '}
        <Link href={langPath(lang, '/compare')} className="text-link">
          {ui.compare}
        </Link>
        {' | '}
        <span>{t.alsoSee}</span>
      </p>
      <nav aria-label={ui.languages} className="mt-6 text-sm" data-testid="facts-lang-switch">
        <span className="text-muted">{ui.languages}: </span>
        <Link href="/facts" hrefLang="en" lang="en" className="text-link">
          English
        </Link>
        {FACTS_LANGS.filter((l) => l !== lang).map((l) => (
          <span key={l}>
            <span aria-hidden="true"> | </span>
            <Link href={langPath(l, '/facts')} hrefLang={l} lang={l} className="text-link">
              {LANG_INFO[l].name}
            </Link>
          </span>
        ))}
      </nav>
    </article>
  );
}
