import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SHOWCASE, SHOWCASE_MAX_BYTES } from '@/lib/showcase';
import { LIVE_TOOLS } from '@/lib/tools';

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
  it('lists eight before/after pairs with unique ids', () => {
    expect(SHOWCASE).toHaveLength(8);
    expect(new Set(SHOWCASE.map((s) => s.id)).size).toBe(SHOWCASE.length);
  });

  it('links every pair to a live tool, named as in the catalogue', () => {
    for (const s of SHOWCASE) {
      const tool = LIVE_TOOLS.find((t) => t.slug === s.toolSlug);
      expect(tool, s.toolSlug).toBeDefined();
      expect(s.tool).toBe(tool!.name);
    }
  });

  it('has short chip labels and no long dashes in any text', () => {
    for (const s of SHOWCASE) {
      expect(s.label.length, s.label).toBeLessThanOrEqual(24);
      expect(JSON.stringify(s)).not.toMatch(/[\u2013\u2014]/);
    }
  });

  it('points at webp files that exist, match the recorded sizes and stay under budget', () => {
    let total = 0;
    for (const s of SHOWCASE)
      for (const [src, size] of [
        [s.before, { width: s.beforeWidth, height: s.beforeHeight }],
        [s.after, { width: s.width, height: s.height }],
      ] as const) {
        expect(src).toMatch(/^\/showcase\/[\w-]+\.webp$/);
        const file = `${PUBLIC}${src}`;
        // one read: size and header come from the same bytes
        const data = readFileSync(file);
        const bytes = data.length;
        expect(bytes, src).toBeLessThanOrEqual(SHOWCASE_MAX_BYTES);
        expect(webpSize(data), src).toEqual(size);
        total += bytes;
      }
    expect(total).toBeLessThanOrEqual(SHOWCASE.length * 2 * SHOWCASE_MAX_BYTES);
  });

  it('keeps 4:3 to 16:9 honest: the before is 4:3 and the after 16:9', () => {
    const wide = SHOWCASE.find((s) => s.toolSlug === '4-3-to-16-9')!;
    expect(wide.beforeWidth / wide.beforeHeight).toBeCloseTo(4 / 3, 2);
    expect(wide.width / wide.height).toBeCloseTo(16 / 9, 2);
  });
});
