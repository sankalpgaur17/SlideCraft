import type { MetadataRoute } from 'next';
import { absoluteUrl } from '@/lib/seo';
import { LIVE_TOOLS, toolHref } from '@/lib/tools';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: absoluteUrl('/'), changeFrequency: 'weekly', priority: 1 },
    { url: absoluteUrl('/tools'), changeFrequency: 'weekly', priority: 0.9 },
    { url: absoluteUrl('/pricing'), changeFrequency: 'weekly', priority: 0.9 },
    { url: absoluteUrl('/about'), changeFrequency: 'monthly', priority: 0.6 },
    { url: absoluteUrl('/feedback'), changeFrequency: 'monthly', priority: 0.3 },
    { url: absoluteUrl('/help'), changeFrequency: 'monthly', priority: 0.4 },
    ...LIVE_TOOLS.map((t) => ({
      url: absoluteUrl(toolHref(t)),
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
  ];
}
