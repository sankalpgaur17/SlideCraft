import type { MetadataRoute } from 'next';
import { absoluteUrl } from '@/lib/seo';
import { LIVE_TOOLS, toolHref } from '@/lib/tools';
import { comparePath } from '@/components/guides/ComparePage';
import { COMPARISONS } from '@/content/compare';
import { counterpart, GUIDES, GUIDES_MODIFIED, guidePath } from '@/content/guides';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: absoluteUrl('/'), changeFrequency: 'weekly', priority: 1 },
    { url: absoluteUrl('/tools'), changeFrequency: 'weekly', priority: 0.9 },
    { url: absoluteUrl('/pricing'), changeFrequency: 'weekly', priority: 0.9 },
    { url: absoluteUrl('/about'), changeFrequency: 'monthly', priority: 0.6 },
    { url: absoluteUrl('/feedback'), changeFrequency: 'monthly', priority: 0.3 },
    { url: absoluteUrl('/facts'), changeFrequency: 'monthly', priority: 0.7 },
    {
      url: absoluteUrl('/guides'),
      changeFrequency: 'weekly',
      priority: 0.7,
      alternates: { languages: { en: absoluteUrl('/guides'), hi: absoluteUrl('/hi/guides') } },
    },
    {
      url: absoluteUrl('/hi/guides'),
      changeFrequency: 'weekly',
      priority: 0.5,
      alternates: { languages: { en: absoluteUrl('/guides'), hi: absoluteUrl('/hi/guides') } },
    },
    { url: absoluteUrl('/compare'), changeFrequency: 'monthly', priority: 0.6 },
    { url: absoluteUrl('/help'), changeFrequency: 'monthly', priority: 0.4 },
    ...GUIDES.map((g) => {
      const other = counterpart(g);
      const en = g.lang === 'en' ? g : other;
      const hi = g.lang === 'hi' ? g : other;
      return {
        url: absoluteUrl(guidePath(g)),
        lastModified: GUIDES_MODIFIED,
        changeFrequency: 'monthly' as const,
        priority: g.lang === 'en' ? 0.6 : 0.5,
        ...(en && hi
          ? {
              alternates: {
                languages: { en: absoluteUrl(guidePath(en)), hi: absoluteUrl(guidePath(hi)) },
              },
            }
          : {}),
      };
    }),
    ...COMPARISONS.map((c) => ({
      url: absoluteUrl(comparePath(c)),
      lastModified: GUIDES_MODIFIED,
      changeFrequency: 'monthly' as const,
      priority: 0.5,
    })),
    ...LIVE_TOOLS.map((t) => ({
      url: absoluteUrl(toolHref(t)),
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
  ];
}
