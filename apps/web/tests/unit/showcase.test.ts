import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SHOWCASE, SHOWCASE_MAX_BYTES } from '@/lib/showcase';
import { LIVE_TOOLS, TOOLS } from '@/lib/tools';

const PUBLIC = fileURLToPath(new URL('../../public', import.meta.url));

/** Width and height of a webp file (lossy VP8, lossless VP8L or extended VP8X). */
function webpSize(b: Buffer): { width: number; height: number } {
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP')
    throw new Error('not a webp file');
  const chunk = b.toString('ascii', 12, 16);
  if (chunk === 'VP8 ')
    return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
  if (chunk === 'VP8L') {
    const bits = b.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8X') return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
  throw new Error(`unknown webp chunk ${chunk}`);
}

describe('showcase slides', () => {
  // the set grows one scenario at a time (docs/showcase.md lists the ones still to add)
  it('lists at least ten before/after pairs with unique ids', () => {
    expect(SHOWCASE.length).toBeGreaterThanOrEqual(10);
    expect(new Set(SHOWCASE.map((s) => s.id)).size).toBe(SHOWCASE.length);
  });

  it('links every pair to a live tool, named as in the catalogue', () => {
    for (const s of SHOWCASE) {
      const tool = LIVE_TOOLS.find((t) => t.slug === s.toolSlug);
      expect(tool, s.toolSlug).toBeDefined();
      expect(s.tool).toBe(tool!.name);
    }
  });

  it('gives every pair a kind that matches the tool, and a one-sentence caption', () => {
    for (const s of SHOWCASE) {
      const tool = TOOLS.find((t) => t.slug === s.toolSlug)!;
      expect(s.kind, s.id).toBe(tool.category === 'ai' ? 'ai' : 'fix');
      expect(s.caption, s.id).toMatch(/^[A-Z0-9][^.!?]*$/);
      expect(s.caption!.length, s.id).toBeLessThanOrEqual(64);
    }
  });

  it('has short chip labels and no long dashes in any text', () => {
    for (const s of SHOWCASE) {
      expect(s.label.length, s.label).toBeLessThanOrEqual(24);
      expect(JSON.stringify(s)).not.toMatch(/[\u2013\u2014]/);
    }
  });

  it('orders the loop so the same tool and two AI pairs never follow each other', () => {
    for (const [i, s] of SHOWCASE.entries()) {
      const next = SHOWCASE[(i + 1) % SHOWCASE.length]!;
      expect(next.toolSlug, `${s.id} then ${next.id}`).not.toBe(s.toolSlug);
      expect(s.kind === 'ai' && next.kind === 'ai', `${s.id} then ${next.id}`).toBe(false);
    }
  });

  it('points at webp files that exist, match the recorded sizes and stay under budget', () => {
    for (const s of SHOWCASE)
      for (const [src, size] of [
        [s.before, { width: s.beforeWidth, height: s.beforeHeight }],
        [s.after, { width: s.width, height: s.height }],
      ] as const) {
        expect(src).toMatch(/^\/showcase\/[\w-]+\.webp$/);
        const data = readFileSync(`${PUBLIC}${src}`);
        expect(data.length, src).toBeLessThanOrEqual(SHOWCASE_MAX_BYTES);
        expect(webpSize(data), src).toEqual(size);
      }
  });

  it('renders every slide 720 px high, 16:9 except the 4:3 before of 4:3 to 16:9', () => {
    for (const s of SHOWCASE) {
      expect(s.height).toBe(720);
      expect(s.beforeHeight).toBe(720);
      expect(s.width / s.height).toBeCloseTo(16 / 9, 2);
      const before = s.toolSlug === '4-3-to-16-9' ? 4 / 3 : 16 / 9;
      expect(s.beforeWidth / s.beforeHeight, s.id).toBeCloseTo(before, 2);
    }
  });
});
