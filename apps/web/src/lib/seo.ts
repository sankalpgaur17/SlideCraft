export const SITE_URL = 'https://slidedeck.in';
export const SITE_NAME = 'SlideDeck';
export const SITE_TITLE = 'SlideDeck — the all-in-one PowerPoint toolkit';
export const SITE_DESCRIPTION =
  'Fix fonts, sizes, colours and layout in any PowerPoint deck. Free to start, no sign-up, and your file stays on your device.';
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

export const websiteJsonLd = () => ({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: SITE_NAME,
  alternateName: SITE_TITLE,
  url: SITE_URL,
});

export const softwareAppJsonLd = (o: { name: string; description: string; path: string }) => ({
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: `${o.name} — ${SITE_NAME}`,
  description: o.description,
  url: absoluteUrl(o.path),
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Any (web browser)',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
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
