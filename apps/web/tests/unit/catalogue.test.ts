import { describe, expect, it } from 'vitest';
import {
  absoluteUrl,
  jsonLdHtml,
  pageMetadata,
  SITE_DESCRIPTION,
  SITE_TITLE,
  softwareAppJsonLd,
} from '@/lib/seo';
import { LIVE_TOOLS, TOOLS } from '@/lib/tools';

describe('tool catalogue', () => {
  it('lists the planned tools with unique slugs', () => {
    expect(TOOLS.map((t) => t.name)).toEqual([
      'Fix fonts',
      'Quality scan',
      'Compress',
      'Merge',
      'Split',
      'Clean file',
      'Extract',
      'PDF → PPT',
      'Translate',
      'Tighten text',
      'Speaker notes',
      'Alt text',
      'Data to chart',
      'Make it professional',
    ]);
    expect(new Set(TOOLS.map((t) => t.slug)).size).toBe(TOOLS.length);
  });

  it('has only Fix fonts live, at its own page', () => {
    expect(LIVE_TOOLS).toEqual([
      expect.objectContaining({ slug: 'fix-fonts', href: '/tools/fix-fonts' }),
    ]);
  });
});

describe('seo helpers', () => {
  it('builds canonical URLs on slidedeck.in', () => {
    expect(absoluteUrl('/')).toBe('https://slidedeck.in');
    expect(absoluteUrl('/tools/fix-fonts')).toBe('https://slidedeck.in/tools/fix-fonts');
  });

  it('uses the descriptor as site title', () => {
    expect(SITE_TITLE).toBe('SlideDeck — the all-in-one PowerPoint toolkit');
  });

  it('escapes JSON-LD for inline HTML', () => {
    const html = jsonLdHtml(softwareAppJsonLd({ name: 'X', description: '</script>', path: '/x' }));
    expect(html).not.toContain('</script>');
    expect(JSON.parse(html)).toMatchObject({
      '@type': 'SoftwareApplication',
      url: 'https://slidedeck.in/x',
    });
  });
});

describe('page metadata', () => {
  it('gives every page its own title, description, Open Graph and Twitter card', () => {
    const m = pageMetadata({ title: 'T — SlideDeck', description: 'D', path: '/tools/x' });
    expect(m.title).toEqual({ absolute: 'T — SlideDeck' });
    expect(m.alternates?.canonical).toBe('/tools/x');
    expect(m.openGraph).toMatchObject({
      type: 'website',
      siteName: SITE_TITLE,
      title: 'T — SlideDeck',
      description: 'D',
      url: '/tools/x',
    });
    expect(m.twitter).toMatchObject({
      card: 'summary_large_image',
      title: 'T — SlideDeck',
      description: 'D',
    });
  });

  it('describes only what is live', () => {
    expect(SITE_DESCRIPTION).toMatch(/Fix fonts/);
    expect(SITE_DESCRIPTION).toMatch(/coming soon/i);
  });
});
