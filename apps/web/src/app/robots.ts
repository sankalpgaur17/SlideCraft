import type { MetadataRoute } from 'next';
import { AI_CRAWLERS } from '@/lib/llms';
import { absoluteUrl } from '@/lib/seo';

export const dynamic = 'force-static';

/** Pass pages and the developer page are for the owner only (they are also `noindex`). */
const PRIVATE = ['/pass', '/dev-ai'];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: '*', allow: '/', disallow: PRIVATE },
      // AI assistants are welcome on the public pages; named so that is explicit.
      { userAgent: [...AI_CRAWLERS], allow: '/', disallow: PRIVATE },
    ],
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}
