import Link from 'next/link';
import { JsonLd } from '@/components/JsonLd';
import { PageHeader } from '@/components/PageHeader';
import {
  guidePath,
  guidesFor,
  type Guide,
  type GuideGroup,
  type GuideLang,
} from '@/content/guides';
import { LANGS, LANG_INFO, langPath } from '@/content/langs';
import { breadcrumbJsonLd, absoluteUrl } from '@/lib/seo';
import { UI } from './labels';

const GROUPS: GuideGroup[] = ['file', 'fix', 'ai'];

/** List of every guide in one language, grouped. */
export function GuideIndex({ lang }: { lang: GuideLang }) {
  const ui = UI[lang];
  const all = guidesFor(lang);
  const path = langPath(lang, '/guides');
  const byGroup = (g: GuideGroup): Guide[] => all.filter((x) => x.group === g);
  return (
    <div lang={lang}>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: ui.home, path: '/' },
          { name: ui.guides, path },
        ])}
      />
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          itemListElement: all.map((g, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            url: absoluteUrl(guidePath(g)),
            name: g.title,
          })),
        }}
      />
      <PageHeader eyebrow={ui.indexEyebrow} title={ui.indexTitle} lead={ui.indexLead} />
      {GROUPS.map((group) => {
        const items = byGroup(group);
        if (!items.length) return null;
        return (
          <section key={group} className="mt-12" aria-labelledby={`gi-${group}`}>
            <h2 id={`gi-${group}`} className="section-title">
              {ui.groups[group]}
            </h2>
            <ul className="mt-5 divide-y divide-line border-y border-line">
              {items.map((g) => (
                <li key={g.slug}>
                  <Link href={guidePath(g)} className="group block py-4">
                    <span className="font-semibold text-ink group-hover:text-brand-text">
                      {g.title}
                    </span>
                    <span className="mt-1 block max-w-[70ch] text-sm text-muted">
                      {g.description}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <nav aria-label={ui.languages} className="mt-10 text-sm">
        <span className="text-muted">{ui.languages}: </span>
        {LANGS.filter((l) => l !== lang && guidesFor(l).length > 0).map((l, idx) => (
          <span key={l}>
            {idx > 0 && <span aria-hidden="true"> | </span>}
            <Link href={langPath(l, '/guides')} hrefLang={l} lang={l} className="text-link">
              {LANG_INFO[l].name}
            </Link>
          </span>
        ))}
      </nav>
    </div>
  );
}

/** Metadata inputs of a guides index page, with hreflang to the other languages. */
export function indexMeta(lang: GuideLang) {
  const ui = UI[lang];
  const languages: Record<string, string> = {};
  for (const l of LANGS) if (guidesFor(l).length > 0) languages[l] = langPath(l, '/guides');
  languages['x-default'] = '/guides';
  return {
    title: `${ui.indexEyebrow} PowerPoint | SlideDeck`,
    description: ui.indexDescription,
    path: langPath(lang, '/guides'),
    locale: LANG_INFO[lang].locale,
    languages,
  };
}
