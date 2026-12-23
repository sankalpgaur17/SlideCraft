import { describe, expect, it } from 'vitest';
import {
  absoluteUrl,
  jsonLdHtml,
  pageMetadata,
  SITE_DESCRIPTION,
  SITE_TITLE,
  softwareAppJsonLd,
} from '@/lib/seo';
import type { ToolPageContent } from '@/components/ToolPage';
import { AI_PAGES, CHECK_PAGES, FIX_PAGES, TOOL_PAGES } from '@/lib/tool-pages';
import { CATEGORIES, isAiTool, LIVE_TOOLS, TOOLS, TOOLS_BY_CATEGORY, toolHref } from '@/lib/tools';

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
          'Slide numbers & footer',
          '4:3 → 16:9',
          'Apply company template',
          'Fix Canva/Google exports',
          'Add logo or watermark',
        ],
      ],
      [
        'PPT Intelligence',
        [
          'Translate',
          'Tighten text',
          'Infographics',
          'Make charts',
          'Tone',
          'Speaker notes',
          'Add images',
        ],
      ],
      ['Check', ['Quality scan', 'Spelling & consistency', 'Brand compliance']],
      ['File tools', ['Compress', 'Merge', 'Split', 'Clean file']],
      [
        'Convert & extract',
        [
          'PDF → PPT',
          'PPT → PDF/images',
          'Extract text, images & notes',
          'PPT → Markdown',
          'Tables → Excel',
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

  it('has every built tool live, each at its own page', () => {
    expect(LIVE_TOOLS.map((t) => t.slug)).toEqual([
      'make-it-professional',
      'fix-fonts',
      'font-sizes',
      'colours-and-theme',
      'alignment-and-spacing',
      'stretched-images',
      'slide-numbers-and-footer',
      '4-3-to-16-9',
      'fix-canva-google-exports',
      'add-logo-watermark',
      'quality-scan',
      'spelling-and-consistency',
      'brand-compliance',
      'compress',
      'merge',
      'split',
      'clean-file',
      'pdf-to-ppt',
      'extract',
      'ppt-to-markdown',
      'tables-to-excel',
      'translate',
      'tighten-text',
      'infographics',
      'data-to-chart',
      'tone',
      'speaker-notes',
    ]);
    expect(toolHref(LIVE_TOOLS[1]!)).toBe('/tools/fix-fonts');
  });

  it('has a page with copy for every live file tool', () => {
    const pages: Record<string, ToolPageContent> = { ...TOOL_PAGES, ...FIX_PAGES, ...CHECK_PAGES };
    for (const t of LIVE_TOOLS.filter((x) => x.slug !== 'fix-fonts' && !isAiTool(x))) {
      const c = pages[t.slug]!;
      expect(c.path).toBe(toolHref(t));
      expect(c.faq).toHaveLength(5);
      expect(c.steps.length).toBeGreaterThanOrEqual(3);
      expect(c.description).toMatch(/never leave/);
    }
  });

  it('has a page for every AI tool, which never claims the file never leaves the device', () => {
    const ai = LIVE_TOOLS.filter(isAiTool);
    expect(ai).toHaveLength(6);
    const pages: Record<string, ToolPageContent> = AI_PAGES;
    for (const t of ai) {
      const c = pages[t.slug]!;
      expect(c.path).toBe(toolHref(t));
      expect(c.ai).toBe(true);
      expect(c.faq.length).toBeGreaterThanOrEqual(3);
      expect(c.faq.length).toBeLessThanOrEqual(4);
      expect(c.steps.length).toBeGreaterThanOrEqual(3);
      const all = JSON.stringify(c);
      expect(all).not.toMatch(/never leave|never uploaded/i);
      expect(all).not.toMatch(/[\u2013\u2014]/);
      expect(c.description).toMatch(/stays on your device/);
    }
    expect(Object.keys(AI_PAGES).sort()).toEqual(ai.map((t) => t.slug).sort());
  });

  it('gives AI tools no free offer in their JSON-LD', () => {
    expect(
      softwareAppJsonLd({ name: 'X', description: 'd', path: '/x', free: false }),
    ).not.toHaveProperty('offers');
    expect(softwareAppJsonLd({ name: 'X', description: 'd', path: '/x' })).toHaveProperty('offers');
  });
});

describe('seo helpers', () => {
  it('builds canonical URLs on slidedeck.in', () => {
    expect(absoluteUrl('/')).toBe('https://slidedeck.in');
    expect(absoluteUrl('/tools/fix-fonts')).toBe('https://slidedeck.in/tools/fix-fonts');
  });

  it('uses the descriptor as site title', () => {
    expect(SITE_TITLE).toBe('SlideDeck | AI PowerPoint editor');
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
    const m = pageMetadata({ title: 'T | SlideDeck', description: 'D', path: '/tools/x' });
    expect(m.title).toEqual({ absolute: 'T | SlideDeck' });
    expect(m.alternates?.canonical).toBe('/tools/x');
    expect(m.openGraph).toMatchObject({
      type: 'website',
      siteName: SITE_TITLE,
      title: 'T | SlideDeck',
      description: 'D',
      url: '/tools/x',
    });
    expect(m.twitter).toMatchObject({
      card: 'summary_large_image',
      title: 'T | SlideDeck',
      description: 'D',
    });
  });

  it('says AI PowerPoint editor and describes only what is live', () => {
    expect(SITE_DESCRIPTION).toMatch(/^SlideDeck is an AI PowerPoint editor\./);
    for (const w of [
      'fix fonts',
      'translate',
      'speaker notes',
      'compress',
      'merge',
      'split',
      'clean',
      'check',
    ])
      expect(SITE_DESCRIPTION).toContain(w);
    expect(SITE_DESCRIPTION).not.toMatch(/infographic|watermark|template|[\u2013\u2014]/i);
  });
});
