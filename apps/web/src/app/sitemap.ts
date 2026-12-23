import type { MetadataRoute } from 'next';
import { absoluteUrl } from '@/lib/seo';
import { LIVE_TOOLS, toolHref } from '@/lib/tools';
import { comparePath } from '@/components/guides/ComparePage';
import { COMPARISONS, comparisonsFor } from '@/content/compare';
import { GUIDES, GUIDES_MODIFIED, guidePath, guidesFor, versions } from '@/content/guides';
import { FACTS_LANGS } from '@/components/guides/FactsTranslated';
import { LANGS, langPath, type Lang } from '@/content/langs';

/** hreflang alternates for pages that exist in several languages, plus x-default (the English page). */
function alternatesFor(pages: readonly (readonly [Lang, string])[]) {
  if (pages.length < 2) return {};
  const languages: Record<string, string> = {};
  for (const [l, path] of pages) languages[l] = absoluteUrl(path);
  const en = pages.find(([l]) => l === 'en');
  if (en) languages['x-default'] = absoluteUrl(en[1]);
  return { alternates: { languages } };
}

function indexEntries(path: string, has: (l: Lang) => boolean, priority: number) {
  const ls = LANGS.filter(has);
  return ls.map((l) => ({
    url: absoluteUrl(langPath(l, path)),
    changeFrequency: 'weekly' as const,
    priority: l === 'en' ? priority : priority - 0.2,
    ...alternatesFor(ls.map((x) => [x, langPath(x, path)] as const)),
  }));
}

function factsEntries() {
  const ls: Lang[] = ['en', ...FACTS_LANGS];
  return ls.map((l) => ({
    url: absoluteUrl(langPath(l, '/facts')),
    changeFrequency: 'monthly' as const,
    priority: l === 'en' ? 0.7 : 0.5,
    ...alternatesFor(ls.map((x) => [x, langPath(x, '/facts')] as const)),
  }));
}

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: absoluteUrl('/'), changeFrequency: 'weekly', priority: 1 },
    { url: absoluteUrl('/tools'), changeFrequency: 'weekly', priority: 0.9 },
    { url: absoluteUrl('/pricing'), changeFrequency: 'weekly', priority: 0.9 },
    { url: absoluteUrl('/about'), changeFrequency: 'monthly', priority: 0.6 },
    { url: absoluteUrl('/feedback'), changeFrequency: 'monthly', priority: 0.3 },
    ...indexEntries('/guides', (l) => guidesFor(l).length > 0, 0.7),
    ...indexEntries('/compare', (l) => comparisonsFor(l).length > 0, 0.6),
    ...factsEntries(),
    { url: absoluteUrl('/help'), changeFrequency: 'monthly', priority: 0.4 },
    ...GUIDES.map((g) => ({
      url: absoluteUrl(guidePath(g)),
      lastModified: GUIDES_MODIFIED,
      changeFrequency: 'monthly' as const,
      priority: g.lang === 'en' ? 0.6 : 0.5,
      ...alternatesFor([g, ...versions(g)].map((x) => [x.lang, guidePath(x)] as const)),
    })),
    ...COMPARISONS.map((c) => ({
      url: absoluteUrl(comparePath(c)),
      lastModified: GUIDES_MODIFIED,
      changeFrequency: 'monthly' as const,
      priority: 0.5,
      ...alternatesFor(
        COMPARISONS.filter((x) => x.slug === c.slug).map(
          (x) => [x.lang ?? 'en', comparePath(x)] as const,
        ),
      ),
    })),
    ...LIVE_TOOLS.map((t) => ({
      url: absoluteUrl(toolHref(t)),
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
  ];
}
