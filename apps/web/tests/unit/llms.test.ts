import { describe, expect, it } from 'vitest';
import { AI_CRAWLERS, llmsFullTxt, llmsTxt } from '@/lib/llms';
import { LIVE_TOOLS, toolHref } from '@/lib/tools';
import { SITE_NAME, SITE_URL } from '@/lib/seo';
import robots from '@/app/robots';

describe('llms.txt', () => {
  const short = llmsTxt();
  const full = llmsFullTxt();

  it('follows the llms.txt layout: H1, summary quote, sections of links', () => {
    expect(short.startsWith(`# ${SITE_NAME}`)).toBe(true);
    expect(short).toMatch(/\n> .+/);
    expect(short).toMatch(/\n## .+/);
  });

  it('lists every live tool once with its absolute link and plan', () => {
    for (const tool of LIVE_TOOLS) {
      const link = `[${tool.name}](${SITE_URL}${toolHref(tool)})`;
      expect(short.split(link).length - 1, tool.name).toBe(1);
      expect(full).toContain(link);
    }
    for (const plan of ['Free', 'Premium', 'Max']) expect(short).toContain(plan);
  });

  it('states the privacy facts and never names a removed or unbuilt tool as live', () => {
    expect(short).toMatch(/stays in (your|the) browser/i);
    expect(short).toMatch(/no sign-up/i);
    expect(short).not.toMatch(/Find & replace|Better titles|Alt text|Accessibility/);
  });

  it('keeps pass and developer pages out and uses no long dashes', () => {
    expect(short + full).not.toContain(`${SITE_URL}/pass`);
    expect(short + full).not.toContain('/dev-ai');
    expect(short + full).not.toMatch(/[–—]/);
  });

  it('full version is a superset with one section per tool', () => {
    expect(full.length).toBeGreaterThan(short.length);
    for (const tool of LIVE_TOOLS) expect(full).toContain(`### ${tool.name}`);
  });
});

describe('robots.txt', () => {
  it('welcomes the main AI crawlers on public pages and keeps pass pages out', () => {
    const { rules } = robots();
    const list = Array.isArray(rules) ? rules : [rules];
    const agents = list.flatMap((r) => (Array.isArray(r.userAgent) ? r.userAgent : [r.userAgent]));
    for (const bot of AI_CRAWLERS) expect(agents).toContain(bot);
    for (const rule of list) {
      expect(rule.allow).toBeTruthy();
      expect([rule.disallow ?? []].flat()).toEqual(expect.arrayContaining(['/pass', '/dev-ai']));
    }
  });
});
