import Link from 'next/link';
import { JsonLd } from '@/components/JsonLd';
import { PageHeader } from '@/components/PageHeader';
import { COMPARISONS, type Comparison } from '@/content/compare';
import { LANG_INFO, langPath, type Lang } from '@/content/langs';
import { UI } from './labels';
import { GUIDES_MODIFIED, GUIDES_PUBLISHED, guideBySlug, guidePath } from '@/content/guides';
import { articleJsonLd, breadcrumbJsonLd, faqJsonLd, pageTitle } from '@/lib/seo';
import { LIVE_TOOLS, toolHref } from '@/lib/tools';

export const compareLang = (c: Comparison): Lang => c.lang ?? 'en';
export const comparePath = (c: Comparison): string =>
  langPath(compareLang(c), `/compare/${c.slug}`);
export const compareVersions = (c: Comparison): Comparison[] =>
  COMPARISONS.filter((x) => x.slug === c.slug && x !== c);
export function compareMeta(c: Comparison) {
  const all = [c, ...compareVersions(c)];
  const languages: Record<string, string> = {};
  for (const x of all) languages[compareLang(x)] = comparePath(x);
  const en = all.find((x) => compareLang(x) === 'en');
  if (en) languages['x-default'] = comparePath(en);
  return {
    title: pageTitle(c.title),
    description: c.description,
    path: comparePath(c),
    ogType: 'article' as const,
    locale: LANG_INFO[compareLang(c)].locale,
    ...(all.length > 1 ? { languages } : {}),
  };
}

export function ComparePage({ item: c }: { item: Comparison }) {
  const lang = compareLang(c);
  const ui = UI[lang];
  const others = compareVersions(c);
  const guides = c.guides.map((s) => guideBySlug(lang, s)).filter((g) => !!g);
  const tools = c.tools.map((s) => LIVE_TOOLS.find((t) => t.slug === s)).filter((t) => !!t);
  return (
    <article data-testid="compare" lang={lang}>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: ui.home, path: '/' },
          { name: ui.compare, path: langPath(lang, '/compare') },
          { name: c.title, path: comparePath(c) },
        ])}
      />
      <JsonLd
        data={articleJsonLd({
          headline: c.title,
          description: c.description,
          path: comparePath(c),
          lang,
          published: GUIDES_PUBLISHED,
          modified: GUIDES_MODIFIED,
        })}
      />
      <JsonLd data={faqJsonLd(c.faq)} />
      <nav aria-label="Breadcrumb" className="mb-4 text-sm text-muted">
        <Link href={langPath(lang, '/compare')} className="hover:text-brand-text">
          {ui.compare}
        </Link>
      </nav>
      <PageHeader title={c.title} lead={c.answer} />
      <div className="mt-8 max-w-[68ch] space-y-3 text-muted">
        {c.intro.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </div>
      <section aria-labelledby="c-table" className="mt-12">
        <h2 id="c-table" className="section-title">
          {ui.glance}
        </h2>
        <div className="mt-5 hidden overflow-x-auto sm:block">
          <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
            <caption className="sr-only">{c.otherName} / SlideDeck</caption>
            <thead>
              <tr className="border-b border-line-strong">
                <th scope="col" className="py-2 pr-4 font-medium text-muted">
                  &nbsp;
                </th>
                <th scope="col" className="py-2 pr-4 font-semibold text-ink">
                  {c.otherName}
                </th>
                <th scope="col" className="py-2 font-semibold text-ink">
                  SlideDeck
                </th>
              </tr>
            </thead>
            <tbody>
              {c.rows.map((r) => (
                <tr key={r.aspect} className="border-b border-line align-top">
                  <th scope="row" className="py-3 pr-4 font-medium text-ink">
                    {r.aspect}
                  </th>
                  <td className="py-3 pr-4 text-muted">{r.other}</td>
                  <td className="py-3 text-muted">{r.us}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-5 space-y-4 sm:hidden" data-testid="compare-stacked">
          {c.rows.map((r) => (
            <div key={r.aspect} className="card p-4">
              <h3 className="font-medium text-ink">{r.aspect}</h3>
              <p className="mt-2 text-sm text-muted">
                <span className="font-semibold text-ink">{c.otherName}: </span>
                {r.other}
              </p>
              <p className="mt-2 text-sm text-muted">
                <span className="font-semibold text-ink">SlideDeck: </span>
                {r.us}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted">{ui.compareNote}</p>
      </section>
      <section className="mt-12 grid gap-8 sm:grid-cols-2" aria-label="Which to choose">
        <div>
          <h2 className="section-title">{ui.whenOther.replace('{x}', c.otherName)}</h2>
          <ul className="mt-4 list-disc space-y-2 pl-5 text-muted">
            {c.chooseOther.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="section-title">{ui.whenUs}</h2>
          <ul className="mt-4 list-disc space-y-2 pl-5 text-muted">
            {c.chooseUs.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      </section>
      <section aria-labelledby="c-faq" className="mt-12">
        <h2 id="c-faq" className="section-title">
          {ui.faq}
        </h2>
        <dl className="mt-5 divide-y divide-line border-y border-line">
          {c.faq.map((f) => (
            <div key={f.q} className="py-4">
              <dt className="font-medium text-ink">{f.q}</dt>
              <dd className="mt-1 max-w-[68ch] text-muted">{f.a}</dd>
            </div>
          ))}
        </dl>
      </section>
      <nav aria-labelledby="c-related" className="mt-12">
        <h2 id="c-related" className="section-title">
          {ui.relatedHeading}
        </h2>
        <ul className="mt-4 space-y-2">
          {tools.map((t) => (
            <li key={t.slug}>
              <Link href={toolHref(t)} className="text-link">
                {t.name}
              </Link>
              <span className="text-muted"> - {t.blurb}</span>
            </li>
          ))}
          {guides.map((g) => (
            <li key={g.slug}>
              <Link href={guidePath(g)} className="text-link">
                {g.title}
              </Link>
            </li>
          ))}
          <li>
            <Link href={langPath(lang, '/facts')} className="text-link">
              {ui.factsLink}
            </Link>
          </li>
        </ul>
      </nav>
      {others.length > 0 && (
        <nav aria-label={ui.languages} className="mt-10 text-sm" data-testid="compare-lang-switch">
          <span className="text-muted">{ui.languages}: </span>
          {others.map((o, idx) => (
            <span key={compareLang(o)}>
              {idx > 0 && <span aria-hidden="true"> | </span>}
              <Link
                href={comparePath(o)}
                hrefLang={compareLang(o)}
                lang={compareLang(o)}
                className="text-link"
              >
                {LANG_INFO[compareLang(o)].name}
              </Link>
            </span>
          ))}
        </nav>
      )}
    </article>
  );
}
