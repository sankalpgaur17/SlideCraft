import Link from 'next/link';
import { JsonLd } from '@/components/JsonLd';
import { PageHeader } from '@/components/PageHeader';
import {
  GROUP_LABEL,
  guidePath,
  guidesFor,
  type Guide,
  type GuideGroup,
  type GuideLang,
} from '@/content/guides';
import { breadcrumbJsonLd, absoluteUrl } from '@/lib/seo';
import { UI } from './labels';

const GROUPS: GuideGroup[] = ['file', 'fix', 'ai'];

/** List of every guide in one language, grouped. */
export function GuideIndex({ lang }: { lang: GuideLang }) {
  const ui = UI[lang];
  const all = guidesFor(lang);
  const path = lang === 'hi' ? '/hi/guides' : '/guides';
  const byGroup = (g: GuideGroup): Guide[] => all.filter((x) => x.group === g);
  return (
    <div lang={lang}>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: UI.en.home, path: '/' },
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
      <PageHeader
        eyebrow={ui.guides}
        title={
          lang === 'hi'
            ? 'PowerPoint के लिए आसान गाइड'
            : 'PowerPoint guides: fix, clean and rewrite decks'
        }
        lead={
          lang === 'hi'
            ? 'PowerPoint फ़ाइलें छोटी करना, जोड़ना, ठीक करना और अनुवाद करना: सीधे जवाब और चरण।'
            : 'Short how-to guides for the PowerPoint problems people search for most. Each gives the answer first, then the steps, common problems and the tool that does it.'
        }
      />
      {GROUPS.map((group) => {
        const items = byGroup(group);
        if (!items.length) return null;
        return (
          <section key={group} className="mt-12" aria-labelledby={`gi-${group}`}>
            <h2 id={`gi-${group}`} className="section-title">
              {GROUP_LABEL[group]}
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
      <p className="mt-10 text-sm">
        {lang === 'en' ? (
          <Link href="/hi/guides" hrefLang="hi" lang="hi" className="text-link">
            हिन्दी गाइड
          </Link>
        ) : (
          <Link href="/guides" hrefLang="en" lang="en" className="text-link">
            All guides in English
          </Link>
        )}
      </p>
    </div>
  );
}
