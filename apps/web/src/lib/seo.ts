import type { Metadata } from 'next';

export const SITE_URL = 'https://slidedeck.in';
export const SITE_NAME = 'SlideDeck';
export const SITE_TITLE = 'SlideDeck | AI PowerPoint editor';
export const SITE_DESCRIPTION =
  'SlideDeck is an AI PowerPoint editor. Make any deck professional in one click, rewrite, translate and add speaker notes with AI, fix fonts, colours and alignment, and compress, merge, split, clean and check decks. Still editable, no sign-up, your file stays on your device.';
export const OG_IMAGE = '/social-1200x630.png';

/** Canonical absolute URL for a site path (`/` → the bare domain). */
export const absoluteUrl = (path: string): string =>
  path === '/' ? SITE_URL : `${SITE_URL}${path}`;

export const organizationJsonLd = () => ({
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: SITE_NAME,
  url: SITE_URL,
  logo: absoluteUrl('/icon-app-512.png'),
  description: SITE_TITLE,
});

/** The site as an app: an AI PowerPoint editor that runs in the browser. */
export const siteAppJsonLd = () => ({
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: SITE_NAME,
  alternateName: 'SlideDeck AI PowerPoint editor',
  url: SITE_URL,
  description: SITE_DESCRIPTION,
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Any (web browser)',
  featureList: [
    'AI rewriting: tighter text, tone, better titles',
    'AI translation into 10 languages',
    'AI speaker notes, alt text and charts from tables',
    'One-click Make it professional',
    'Free compress, merge, split, clean and PDF to PPT',
  ],
  publisher: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
});

export const websiteJsonLd = () => ({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: SITE_NAME,
  alternateName: SITE_TITLE,
  url: SITE_URL,
});

export const softwareAppJsonLd = (o: {
  name: string;
  description: string;
  path: string;
  /** Free tools carry a zero-price offer; AI tools (prices later) carry none. */
  free?: boolean;
}) => ({
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: `${o.name} | ${SITE_NAME}`,
  description: o.description,
  url: absoluteUrl(o.path),
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Any (web browser)',
  ...(o.free === false ? {} : { offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' } }),
  publisher: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
});

export const faqJsonLd = (items: readonly { q: string; a: string }[]) => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: items.map((i) => ({
    '@type': 'Question',
    name: i.q,
    acceptedAnswer: { '@type': 'Answer', text: i.a },
  })),
});

/** JSON for a `<script type="application/ld+json">`, safe to inline in HTML. */
export const jsonLdHtml = (data: unknown): string => JSON.stringify(data).replace(/</g, '\\u003c');

/**
 * Full metadata for one page: title (absolute, already including the brand), description,
 * canonical URL, Open Graph and Twitter card, so no page inherits another page's values.
 */
export function pageMetadata(o: { title: string; description: string; path: string }): Metadata {
  const image = { url: OG_IMAGE, width: 1200, height: 630, alt: SITE_TITLE };
  return {
    title: { absolute: o.title },
    description: o.description,
    alternates: { canonical: o.path },
    openGraph: {
      type: 'website',
      siteName: SITE_TITLE,
      title: o.title,
      description: o.description,
      url: o.path,
      images: [image],
    },
    twitter: {
      card: 'summary_large_image',
      title: o.title,
      description: o.description,
      images: [OG_IMAGE],
    },
  };
}

/** Page title with the brand: `Fix fonts in PowerPoint | SlideDeck`. */
export const pageTitle = (t: string): string => `${t} | ${SITE_NAME}`;
