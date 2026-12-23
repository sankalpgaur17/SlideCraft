import Link from 'next/link';
import { JsonLd } from '@/components/JsonLd';
import { PageHeader } from '@/components/PageHeader';
import { PlanChip } from '@/components/PlanChip';
import {
  guideBySlug,
  GUIDES_MODIFIED,
  GUIDES_PUBLISHED,
  guidePath,
  versions,
  type Guide,
} from '@/content/guides';
import { LANG_INFO, langPath } from '@/content/langs';
import { articleJsonLd, breadcrumbJsonLd, faqJsonLd, howToJsonLd, pageTitle } from '@/lib/seo';
import { LIVE_TOOLS, toolHref } from '@/lib/tools';
import { UI } from './labels';

/** Metadata inputs of a guide (title with brand, description, path, hreflang set). */
export function guideMeta(g: Guide) {
  const all = [g, ...versions(g)];
  const en = all.find((x) => x.lang === 'en');
  const languages: Record<string, string> = {};
  for (const x of all) languages[x.lang] = guidePath(x);
  if (en) languages['x-default'] = guidePath(en);
  return {
    title: pageTitle(g.title),
    description: g.description,
    path: guidePath(g),
    ogType: 'article' as const,
    locale: LANG_INFO[g.lang].locale,
    ...(all.length > 1 ? { languages } : {}),
  };
}

/** One guide, rendered the same way for every guide and both languages. */
export function GuidePage({ guide: g }: { guide: Guide }) {
  const ui = UI[g.lang];
  const tool = LIVE_TOOLS.find((t) => t.slug === g.tool);
  const others = versions(g);
  const home = langPath(g.lang, '/guides');
  const related = g.related.map((slug) => guideBySlug(g.lang, slug)).filter((x): x is Guide => !!x);
  return (
    <article lang={g.lang} data-testid="guide">
      <JsonLd
        data={breadcrumbJsonLd([
          { name: ui.home, path: '/' },
          { name: ui.guides, path: home },
          { name: g.title, path: guidePath(g) },
        ])}
      />
      <JsonLd
        data={articleJsonLd({
          headline: g.title,
          description: g.description,
          path: guidePath(g),
          lang: g.lang,
          published: GUIDES_PUBLISHED,
          modified: GUIDES_MODIFIED,
        })}
      />
      <JsonLd
        data={howToJsonLd({
          name: g.title,
          description: g.description,
          lang: g.lang,
          steps: g.steps,
          stepLabel: ui.step,
        })}
      />
      <JsonLd data={faqJsonLd(g.faq)} />
      <nav aria-label="Breadcrumb" className="mb-4 text-sm text-muted">
        <Link href={home} className="hover:text-brand-text">
          {ui.guides}
        </Link>
        <span aria-hidden="true"> / </span>
        <span>{ui.groups[g.group]}</span>
      </nav>
      <PageHeader title={g.title} lead={g.answer} />
      {tool && (
        <div className="card mt-8 flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <p className="eyebrow">{ui.tool}</p>
            <p className="mt-1 flex items-center gap-2 font-medium text-ink">
              <span lang="en">{tool.name}</span>
              <PlanChip plan={tool.plan} />
              {tool.plan === 'free' && <span className="text-sm text-muted">{ui.free}</span>}
            </p>
            {g.lang !== 'en' && g.lang !== 'hi' && (
              <p className="mt-1 text-sm text-muted" data-testid="tool-english">
                {ui.toolEnglish}
              </p>
            )}
          </div>
          <Link href={toolHref(tool)} className="btn btn-primary" data-testid="guide-cta">
            {g.cta}
          </Link>
        </div>
      )}
      {g.qa?.map((x, i) => (
        <section key={x.q} aria-labelledby={`g-qa-${i}`} className="mt-12" data-testid="guide-qa">
          <h2 id={`g-qa-${i}`} className="section-title">
            {x.q}
          </h2>
          <p className="mt-3 max-w-[68ch] text-ink">{x.a}</p>
        </section>
      ))}
      <section aria-labelledby="g-why" className="mt-12">
        <h2 id="g-why" className="section-title">
          {ui.why}
        </h2>
        <div className="mt-4 max-w-[68ch] space-y-3 text-muted">
          {g.why.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
      </section>
      <section aria-labelledby="g-steps" className="mt-12">
        <h2 id="g-steps" className="section-title">
          {ui.steps}
        </h2>
        <ol className="mt-5 max-w-[68ch] space-y-4">
          {g.steps.map((s, i) => (
            <li key={s} className="flex gap-4 text-ink">
              <span
                aria-hidden="true"
                className="font-display w-7 shrink-0 text-[28px] leading-none text-accent italic"
              >
                {i + 1}
              </span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
      </section>
      {g.check && (
        <section aria-labelledby="g-check" className="mt-12">
          <h2 id="g-check" className="section-title">
            {ui.check}
          </h2>
          <ul className="mt-4 max-w-[68ch] list-disc space-y-2 pl-5 text-muted">
            {g.check.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </section>
      )}
      <section aria-labelledby="g-problems" className="mt-12">
        <h2 id="g-problems" className="section-title">
          {ui.problems}
        </h2>
        <dl className="mt-5 divide-y divide-line border-y border-line">
          {g.problems.map((p) => (
            <div key={p.problem} className="py-4">
              <dt className="font-medium text-ink">{p.problem}</dt>
              <dd className="mt-1 max-w-[68ch] text-muted">{p.fix}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section aria-labelledby="g-faq" className="mt-12">
        <h2 id="g-faq" className="section-title">
          {ui.faq}
        </h2>
        <dl className="mt-5 divide-y divide-line border-y border-line">
          {g.faq.map((f) => (
            <div key={f.q} className="py-4">
              <dt className="font-medium text-ink">{f.q}</dt>
              <dd className="mt-1 max-w-[68ch] text-muted">{f.a}</dd>
            </div>
          ))}
        </dl>
      </section>
      {related.length > 0 && (
        <nav aria-labelledby="g-related" className="mt-12">
          <h2 id="g-related" className="section-title">
            {ui.related}
          </h2>
          <ul className="mt-4 space-y-2">
            {related.map((r) => (
              <li key={r.slug}>
                <Link href={guidePath(r)} className="text-link">
                  {r.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {others.length > 0 && (
        <nav aria-label={ui.languages} className="mt-10 text-sm" data-testid="guide-lang-switch">
          <span className="text-muted">{ui.languages}: </span>
          {others.map((o, idx) => (
            <span key={o.lang}>
              {idx > 0 && <span aria-hidden="true"> | </span>}
              <Link href={guidePath(o)} hrefLang={o.lang} lang={o.lang} className="text-link">
                {LANG_INFO[o.lang].name}
              </Link>
            </span>
          ))}
        </nav>
      )}
    </article>
  );
}
