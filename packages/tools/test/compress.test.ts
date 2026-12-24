import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { loadDeck, openPackage, PptxError, verifyPackage } from '@slidecraft/pptx-core';
import { compressDeck, COMPRESS_LEVELS, formatBytes, ToolError } from '../src/index.js';
import { unzipSync as unzip, zipSync } from 'fflate';
import jpeg from 'jpeg-js';
import type { CompressResult, ImageCodec } from '../src/index.js';
import { sizeOf } from '../../pptx-core/test/helpers/images.js';
import { generateCorpus } from '../../pptx-core/test/helpers/corpus.js';
import { buildFixtureDecks } from '../../pptx-core/test/helpers/fixture-decks.js';
import { buildRichDeck } from '../../pptx-core/test/helpers/structure-decks.js';
import { checkImageRels } from '../src/file-tools/compress.js';
import { asyncCodec, nodeCodec, resizeBilinear } from './helpers/node-codec.js';
import { exif, icc, withSegments } from './helpers/jpeg-segments.js';
import { makePng } from '../../pptx-core/test/helpers/images.js';
import { OpcPatch } from '../../pptx-core/test/helpers/opc-patch.js';
import { buildImageDeck, IMAGES } from './helpers/image-deck.js';

const deck = buildImageDeck();
const pristine = Buffer.from(deck);
const run = (o = {}, codec: ImageCodec = nodeCodec): Promise<CompressResult> =>
  compressDeck(deck, { fileName: 'Photos.pptx', ...o }, codec);
const byPart = (r: CompressResult) => new Map(r.report.images.map((i) => [i.part, i]));
const skipped = (r: CompressResult) =>
  Object.fromEntries(r.report.skipped.map((s) => [s.part, s.reason]));

describe('compressDeck default keeps the template', () => {
  it('leaves unused layouts alone unless asked', async () => {
    const r = await run();
    expect(r.report.layoutsRemoved).toEqual([]);
    expect(unzipSync(r.bytes)['ppt/slideLayouts/slideLayout2.xml']).toBeDefined();
  });
});

describe('compressDeck (balanced, unused layouts and media removed on request)', async () => {
  const r = await run({ removeUnused: true });
  const files = unzipSync(r.bytes);

  it('makes the file much smaller and passes verification', () => {
    expect(r.report.before).toBe(deck.length);
    expect(r.report.after).toBe(r.bytes.length);
    expect(r.report.after).toBeLessThan(r.report.before * 0.5);
    expect(r.report.changed).toBe(true);
    expect(r.verify.ok).toBe(true);
    expect(verifyPackage(r.bytes).problems).toEqual([]);
    expect(r.fileName).toBe('Photos-compressed.pptx');
    expect(loadDeck(openPackage(r.bytes)).slides).toHaveLength(4);
  });

  it('turns an opaque photo PNG into a JPEG at the displayed size', () => {
    const img = byPart(r).get('/ppt/media/image1.png')!;
    expect(img).toMatchObject({
      newPart: '/ppt/media/image1.jpeg',
      newContentType: 'image/jpeg',
      width: 500,
      height: 375,
      newWidth: 225,
      newHeight: 169,
      slides: [1],
    });
    expect(files['ppt/media/image1.png']).toBeUndefined();
    expect(sizeOf(files['ppt/media/image1.jpeg']!)).toEqual({ width: 225, height: 169 });
    expect(strFromU8(files['ppt/slides/_rels/slide1.xml.rels']!)).toContain('../media/image1.jpeg');
  });

  it('merges identical media and sizes for the largest use (crop kept in full)', () => {
    expect(r.report.duplicatesRemoved).toBe(1);
    expect(files['ppt/media/image4.jpeg']).toBeUndefined();
    const img = byPart(r).get('/ppt/media/image2.jpeg')!;
    // the cropped use (2 in showing the middle half: 4 in for the whole image) needs 600 px
    // wide, more than the 2.5 × 1.875 in use on slide 2 (375 × 282 px)
    expect(img).toMatchObject({ newWidth: 600, newHeight: 450, slides: [1, 2] });
    expect(strFromU8(files['ppt/slides/_rels/slide2.xml.rels']!)).toMatch(
      /Id="rIdD"[^>]*Target="..\/media\/image2.jpeg"/,
    );
  });

  it('keeps a transparent PNG as PNG and a flat graphic as PNG', () => {
    const alpha = byPart(r).get('/ppt/media/image3.png')!;
    expect(alpha).toMatchObject({ newContentType: 'image/png', newWidth: 150, newHeight: 150 });
    const flat = byPart(r).get('/ppt/media/image8.png')!;
    expect(flat).toMatchObject({ newContentType: 'image/png', newWidth: 300, newHeight: 150 });
  });

  it('skips what it must not or need not touch', () => {
    expect(skipped(r)).toEqual({
      '/ppt/media/image5.png': 'small-saving',
      '/ppt/media/image6.gif': 'unsupported-type',
      '/ppt/media/image7.jpeg': 'tiled',
      '/ppt/media/media1.mp4': 'audio-video',
    });
    expect(files['ppt/media/media1.mp4']).toEqual(new Uint8Array(2048).fill(7));
    expect(files['ppt/media/image7.jpeg']).toEqual(IMAGES.tile);
  });

  it('removes unused layouts and images', () => {
    expect(r.report.layoutsRemoved).toEqual(['/ppt/slideLayouts/slideLayout2.xml']);
    expect(r.report.prunedParts).toEqual(
      expect.arrayContaining(['/ppt/media/image9.png', '/ppt/media/image10.jpeg']),
    );
    expect(files['ppt/media/image10.jpeg']).toBeUndefined();
  });

  it('never changes the input', () => {
    expect(Buffer.from(deck).equals(pristine)).toBe(true);
  });
});

describe('compressDeck options', () => {
  it('Smaller and Best quality use their own resolution', async () => {
    const small = byPart(await run({ level: 'smaller' })).get('/ppt/media/image1.png')!;
    expect([small.newWidth, small.newHeight]).toEqual([165, 124]);
    const best = byPart(await run({ level: 'best' })).get('/ppt/media/image1.png')!;
    expect([best.newWidth, best.newHeight]).toEqual([331, 248]);
    expect(COMPRESS_LEVELS.best).toEqual({ ppi: 220, quality: 0.9 });
  });

  it('keeps PNGs when asked and leaves unused parts when asked', async () => {
    const r = await run({ pngToJpeg: false, removeUnused: false });
    expect(byPart(r).get('/ppt/media/image1.png')!.newContentType).toBe('image/png');
    expect(skipped(r)['/ppt/media/image9.png']).toBe('unused');
    expect(r.report.layoutsRemoved).toEqual([]);
    const files = unzipSync(r.bytes);
    expect(files['ppt/media/image10.jpeg']).toBeDefined();
    expect(r.verify.ok).toBe(true);
  });

  it('works with an asynchronous (browser-like) codec', async () => {
    const a = await run({}, asyncCodec);
    const b = await run();
    expect(a.bytes).toEqual(b.bytes);
  });

  it('reports images it cannot decode and keeps them', async () => {
    const broken: ImageCodec = {
      ...nodeCodec,
      decode: () => {
        throw new Error('bad');
      },
    };
    const r = await run({}, broken);
    expect(r.report.images).toEqual([]);
    expect(skipped(r)['/ppt/media/image1.png']).toBe('decode-failed');
    expect(r.verify.ok).toBe(true);
  });

  it('skips images too large to decode safely', async () => {
    const huge: ImageCodec = {
      ...nodeCodec,
      decode: () => ({ width: 20000, height: 20000, hasAlpha: false, pixels: new Uint8Array(4) }),
    };
    expect(skipped(await run({}, huge))['/ppt/media/image1.png']).toBe('too-large');
  });

  it('skips images whose header says they are too large, without decoding them', async () => {
    let decoded = 0;
    const counting: ImageCodec = {
      ...nodeCodec,
      decode: (b, ct) => {
        decoded++;
        return nodeCodec.decode(b, ct);
      },
    };
    const huge = makePng(4, 4);
    huge.set([0, 0, 0x4e, 0x20, 0, 0, 0x4e, 0x20], 16); // IHDR 20000×20000
    const big = new OpcPatch(deck).add('ppt/media/image1.png', huge).bytes();
    const r = await compressDeck(big, {}, counting);
    expect(skipped(r)['/ppt/media/image1.png']).toBe('too-large');
    const all = await compressDeck(deck, {}, counting);
    expect(decoded).toBeGreaterThan(0);
    expect(all.report.images.length).toBeGreaterThan(0);
  });

  it('keeps JPEGs with an EXIF rotation or a non-sRGB colour profile, and reports progress', async () => {
    const rotated = withSegments(IMAGES.big, exif(6));
    const p3 = withSegments(IMAGES.layout, icc('RGB ', 'Display P3'));
    const srgb = withSegments(IMAGES.tile, icc('RGB ', 'sRGB IEC61966-2.1'));
    const input = new OpcPatch(deck)
      .add('ppt/media/image2.jpeg', rotated)
      .add('ppt/media/image4.jpeg', rotated)
      .add('ppt/media/image10.jpeg', p3)
      .add('ppt/media/image7.jpeg', srgb)
      .bytes();
    const progress: [number, number][] = [];
    const r = await compressDeck(
      input,
      { removeUnused: false, onProgress: (d, t) => progress.push([d, t]) },
      nodeCodec,
    );
    const s = skipped(r);
    expect(s['/ppt/media/image2.jpeg']).toBe('orientation');
    expect(s['/ppt/media/image10.jpeg']).toBe('colour-profile');
    expect(s['/ppt/media/image7.jpeg']).not.toBe('colour-profile');
    expect(r.verify.ok).toBe(true);
    const total = progress[0]![1];
    expect(progress[0]).toEqual([0, total]);
    expect(progress.at(-1)).toEqual([total, total]);
    expect(progress).toHaveLength(total + 1);
  });

  it('rejects unknown options', async () => {
    await expect(run({ level: 'tiny' })).rejects.toBeInstanceOf(ToolError);
    await expect(run({ pngToJpeg: 'yes' })).rejects.toBeInstanceOf(ToolError);
  });

  it('rejects a file that is not a deck', async () => {
    await expect(compressDeck(new Uint8Array([1, 2, 3]), {}, nodeCodec)).rejects.toBeInstanceOf(
      PptxError,
    );
  });

  it('flags image relationships that point somewhere unexpected', () => {
    const a = openPackage(deck);
    const report = {
      ok: true,
      differences: [],
      changedParts: [],
      removedParts: [],
      counts: { slides: 0, shapes: 0, runs: 0 },
    };
    // claim image1 moved, but the output (the same deck) still points at the old part
    checkImageRels(
      a,
      a,
      new Map([['/ppt/media/image1.png', '/ppt/media/image1.jpeg']]),
      true,
      report,
    );
    expect(report.ok).toBe(false);
    expect(report.differences).toHaveLength(1);
    const clean = { ...report, ok: true, differences: [] };
    const other = openPackage(buildImageDeck());
    checkImageRels(a, other, new Map(), false, clean);
    expect(clean.ok).toBe(true);
  });

  it('handles a deck with no images at all', async () => {
    const plain = buildRichDeck();
    const r = await compressDeck(plain, { removeUnused: false }, nodeCodec);
    expect(r.verify.ok).toBe(true);
    expect(r.fileName).toBe('presentation-compressed.pptx');
  });
});

describe('compressDeck on generated decks', () => {
  it('compresses every corpus and fixture deck into a verified file', async () => {
    for (const d of [...(await generateCorpus()), ...buildFixtureDecks()]) {
      const r = await compressDeck(d.bytes, {}, nodeCodec);
      expect(r.verify.ok, d.name).toBe(true);
      if (verifyPackage(d.bytes).ok) expect(verifyPackage(r.bytes).ok, d.name).toBe(true);
    }
  }, 30000);
});

describe('resizeBilinear (test codec)', () => {
  it('averages neighbours', () => {
    const src = new Uint8Array([0, 0, 0, 255, 255, 255, 255, 255]);
    expect([...resizeBilinear(src, 2, 1, 1, 1)]).toEqual([128, 128, 128, 255]);
  });
});

describe('compressDeck never makes a file bigger', () => {
  it('returns the original unchanged when nothing makes it smaller', async () => {
    const plain = (await run()).bytes; // compressed once already
    const r = await compressDeck(plain, {}, nodeCodec);
    expect(r.report.alreadySmall).toBe(true);
    expect(r.bytes).toBe(plain);
    expect(r.report.changed).toBe(false);
    expect(r.report.after).toBe(plain.length);
    expect(r.report.summary).toMatch(/already small .*Nothing was changed/);
  });

  it('says how much smaller in plain words', async () => {
    const r = await run();
    expect(r.report.alreadySmall).toBe(false);
    expect(r.report.summary).toMatch(/^\d+(\.\d)? (KB|MB) to \d+(\.\d)? (KB|MB) \(\d+% smaller\)$/);
    expect(formatBytes(500)).toBe('500 bytes');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(3.45 * 1024 * 1024)).toBe('3.5 MB');
    expect(formatBytes(123 * 1024 * 1024)).toBe('123 MB');
  });

  it('keeps a screenshot of text sharp', async () => {
    const w = 800;
    const h = 600;
    const data = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const v = y % 16 > 2 && y % 16 < 9 && x % 7 < 3 && x > 20 ? 20 : 250;
        data[i] = data[i + 1] = data[i + 2] = v;
        data[i + 3] = 255;
      }
    const text = new Uint8Array(jpeg.encode({ data, width: w, height: h }, 98).data);
    const files = unzip(deck);
    files['ppt/media/image2.jpeg'] = text;
    const r = await compressDeck(zipSync(files), { level: 'smaller' }, nodeCodec);
    expect(r.verify.ok).toBe(true);
    const img = r.report.images.find((i) => i.part === '/ppt/media/image2.jpeg');
    // shown 4 in wide (cropped to half of 2 in): 220 ppi needs 880 px, so no downscale
    expect(img?.sharp ?? false).toBe(true);
    expect(img?.newWidth).toBe(800);
  });
});
