import { describe, expect, it } from 'vitest';
import {
  absoluteUrl,
  jsonLdHtml,
  pageMetadata,
  SITE_DESCRIPTION,
  SITE_TITLE,
  softwareAppJsonLd,
} from '@/lib/seo';
import { CATEGORIES, LIVE_TOOLS, TOOLS, TOOLS_BY_CATEGORY, toolHref } from '@/lib/tools';

describe('tool catalogue', () => {
  it('has the five categories in order, with their tools in order', () => {
    expect(TOOLS_BY_CATEGORY.map((c) => [c.label, c.tools.map((t) => t.name)])).toEqual([
      [
        'Fix & polish',
        [
          'Make it professional',
          'Fix fonts',
          'Font sizes',
          'Colours & theme',
          'Alignment & spacing',
          'Stretched images',
          '4:3 → 16:9',
          'Apply company template',
          'Fix Canva/Google exports',
        ],
      ],
      ['Check', ['Quality scan', 'Accessibility', 'Spelling & consistency', 'Brand compliance']],
      ['File tools', ['Compress', 'Merge', 'Split', 'Clean file']],
      ['Convert & extract', ['PDF → PPT', 'PPT → PDF/images', 'Extract text, images & notes']],
      [
        'AI writing',
        [
          'Translate',
          'Tighten text',
          'Tone',
          'Better titles',
          'Speaker notes',
          'Alt text',
          'Data to chart',
        ],
      ],
    ]);
    expect(CATEGORIES.map((c) => c.label)).toEqual(TOOLS_BY_CATEGORY.map((c) => c.label));
  });

  it('has unique, URL-safe slugs and a blurb for every tool', () => {
    expect(new Set(TOOLS.map((t) => t.slug)).size).toBe(TOOLS.length);
    for (const t of TOOLS) {
      expect(t.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(t.blurb.length).toBeGreaterThan(0);
    }
  });

  it('has only Fix fonts live, at its own page', () => {
    expect(LIVE_TOOLS.map((t) => t.slug)).toEqual(['fix-fonts']);
    expect(toolHref(LIVE_TOOLS[0]!)).toBe('/tools/fix-fonts');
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
