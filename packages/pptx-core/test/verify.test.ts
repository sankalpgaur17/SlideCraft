import { describe, expect, it } from 'vitest';
import { ErrorCode, PptxError, openPackage, verifyPackage } from '../src/index.js';
import { addPart } from '../src/internal.js';
import { writePackage } from '../src/index.js';
import { inflateEntry, readZip } from '../src/zip/read.js';
import { deflateEntry, writeZip } from '../src/zip/write.js';
import { generateCorpus } from './helpers/corpus.js';

const dec = new TextDecoder();
const enc = new TextEncoder();

const SLIDES: Record<string, number> = {
  'text-basic': 1,
  'notes-10': 10,
  table: 1,
  charts: 2,
  images: 1,
  'layout-4x3': 1,
  scripts: 1,
  master: 1,
};

async function deck(name: string): Promise<Uint8Array> {
  const d = (await generateCorpus()).find((x) => x.name === name);
  if (!d) throw new Error(`no deck ${name}`);
  return d.bytes;
}

/** Rebuilds the archive; `edit` returns new text/bytes for an entry, or null to drop it. */
function rebuild(
  bytes: Uint8Array,
  edit: (name: string, data: Uint8Array) => Uint8Array | null,
): Uint8Array {
  const out = [];
  for (const e of readZip(bytes)) {
    const next = edit(e.name, inflateEntry(e));
    if (next) out.push(deflateEntry(e.name, next));
  }
  return writeZip(out);
}

const editText = (bytes: Uint8Array, name: string, fn: (s: string) => string): Uint8Array =>
  rebuild(bytes, (n, d) => (n === name ? enc.encode(fn(dec.decode(d))) : d));

describe('verifyPackage', () => {
  it('passes every corpus deck with the right slide count', async () => {
    for (const d of await generateCorpus()) {
      const r = verifyPackage(d.bytes);
      expect(r.problems, d.name).toEqual([]);
      expect(r.ok).toBe(true);
      expect(r.slideCount, d.name).toBe(SLIDES[d.name]);
      expect(r.partCount).toBeGreaterThan(0);
      expect(r.relationshipCount).toBeGreaterThan(0);
    }
  });

  it('reports a dangling relationship when a media part is removed', async () => {
    const bytes = await deck('images');
    const media = readZip(bytes).find((e) => e.name.startsWith('ppt/media/'))!.name;
    const broken = rebuild(bytes, (n, d) => (n === media ? null : d));
    const r = verifyPackage(broken);
    expect(r.ok).toBe(false);
    expect(r.problems.some((p) => p.code === 'DANGLING_RELATIONSHIP')).toBe(true);
  });

  it('reports a missing content type when the png Default is deleted', async () => {
    const bytes = await deck('images');
    const broken = editText(bytes, '[Content_Types].xml', (s) =>
      s.replace(/<Default[^>]*Extension="png"[^>]*\/>/i, ''),
    );
    const r = verifyPackage(broken);
    expect(r.problems.some((p) => p.code === 'MISSING_CONTENT_TYPE')).toBe(true);
  });

  it('reports a slide list mismatch when a sldId is deleted', async () => {
    const bytes = await deck('notes-10');
    const broken = editText(bytes, 'ppt/presentation.xml', (s) =>
      s.replace(/<p:sldId [^>]*\/>/, ''),
    );
    const r = verifyPackage(broken);
    expect(r.problems.some((p) => p.code === 'SLIDE_LIST_MISMATCH')).toBe(true);
  });

  it('reports COUNT_CHANGED against a baseline', async () => {
    const bytes = await deck('text-basic');
    const baseline = verifyPackage(bytes);
    const pkg = openPackage(bytes);
    addPart(pkg, '/ppt/extra.bin', new Uint8Array([1]), 'application/octet-stream');
    const r = verifyPackage(writePackage(pkg), baseline);
    expect(r.problems.some((p) => p.code === 'COUNT_CHANGED')).toBe(true);
    expect(verifyPackage(bytes, baseline).ok).toBe(true);
  });

  it('propagates PptxError for unreadable input', () => {
    try {
      verifyPackage(new Uint8Array([1, 2, 3]));
      throw new Error('expected throw');
    } catch (e) {
      expect(e).toBeInstanceOf(PptxError);
      expect((e as PptxError).code).toBe(ErrorCode.NOT_ZIP);
    }
  });
});
