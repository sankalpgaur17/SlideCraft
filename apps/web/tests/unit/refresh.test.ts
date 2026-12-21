import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SHOWCASE } from '@/lib/showcase';
import { LIVE_TOOLS } from '@/lib/tools';

/** En and em dashes, never used on the site. */
const LONG_DASH = new RegExp('[\\u2013\\u2014]');

const publicFile = (p: string): string =>
  fileURLToPath(new URL(`../../public${p}`, import.meta.url));

describe('hero showcase manifest', () => {
  it('has at least 6 pairs with unique ids (the hero plays them all)', () => {
    expect(SHOWCASE.length).toBeGreaterThanOrEqual(6);
    expect(new Set(SHOWCASE.map((s) => s.id)).size).toBe(SHOWCASE.length);
  });

  it('links every card to a live tool page', () => {
    const live = new Set(LIVE_TOOLS.map((t) => t.slug));
    for (const s of SHOWCASE) expect(live.has(s.toolSlug), s.toolSlug).toBe(true);
  });

  it('has a short label, a size and both pictures in public/', () => {
    for (const s of SHOWCASE) {
      expect(s.label.length).toBeGreaterThan(0);
      expect(s.label.length).toBeLessThanOrEqual(24);
      expect(s.width).toBeGreaterThan(0);
      expect(s.height).toBeGreaterThan(0);
      for (const p of [s.before, s.after]) {
        expect(p.startsWith('/showcase/'), p).toBe(true);
        expect(existsSync(publicFile(p)), p).toBe(true);
      }
    }
  });

  it('uses no long dashes in its labels', () => {
    for (const s of SHOWCASE) expect(s.label + s.tool).not.toMatch(LONG_DASH);
  });
});
