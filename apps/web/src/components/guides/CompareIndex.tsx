import Link from 'next/link';
import { JsonLd } from '@/components/JsonLd';
import { PageHeader } from '@/components/PageHeader';
import { comparisonsFor } from '@/content/compare';
import { LANG_INFO, langPath, LANGS, type Lang } from '@/content/langs';
import { breadcrumbJsonLd } from '@/lib/seo';
import { comparePath } from './ComparePage';
import { UI } from './labels';

export function CompareIndex({ lang }: { lang: Lang }) {
  const ui = UI[lang];
  return (
    <div lang={lang}>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: ui.home, path: '/' },
          { name: ui.compare, path: langPath(lang, '/compare') },
        ])}
      />
      <PageHeader eyebrow={ui.compare} title={ui.compareIndexTitle} lead={ui.compareIndexLead} />
      <ul className="mt-10 divide-y divide-line border-y border-line">
        {comparisonsFor(lang).map((c) => (
          <li key={c.slug}>
            <Link href={comparePath(c)} className="group block py-4">
              <span className="font-semibold text-ink group-hover:text-brand-text">{c.title}</span>
              <span className="mt-1 block max-w-[70ch] text-sm text-muted">{c.description}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-muted">{ui.compareNote}</p>
      <nav aria-label={ui.languages} className="mt-8 text-sm">
        <span className="text-muted">{ui.languages}: </span>
        {LANGS.filter((l) => l !== lang && comparisonsFor(l).length > 0).map((l, idx) => (
          <span key={l}>
            {idx > 0 && <span aria-hidden="true"> | </span>}
            <Link href={langPath(l, '/compare')} hrefLang={l} lang={l} className="text-link">
              {LANG_INFO[l].name}
            </Link>
          </span>
        ))}
      </nav>
    </div>
  );
}

/** Metadata inputs of a compare index page. */
export function compareIndexMeta(lang: Lang) {
  const ui = UI[lang];
  const languages: Record<string, string> = {};
  for (const l of LANGS) if (comparisonsFor(l).length > 0) languages[l] = langPath(l, '/compare');
  languages['x-default'] = '/compare';
  return {
    title: `${ui.compareIndexTitle} | SlideDeck`,
    description: ui.compareIndexDescription,
    path: langPath(lang, '/compare'),
    locale: LANG_INFO[lang].locale,
    languages,
  };
}
