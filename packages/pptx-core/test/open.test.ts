import { describe, expect, it } from 'vitest';
import { ErrorCode, PptxError, openPackage } from '../src/index.js';
import { inflateEntry, readZip } from '../src/zip/read.js';
import { deflateEntry, writeZip } from '../src/zip/write.js';
import { generateCorpus } from './helpers/corpus.js';

const SLIDE_CT = 'application/vnd.openxmlformats-officedocument.presentationml.slide+xml';
const MAIN_PPTX =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const dec = new TextDecoder();
const enc = new TextEncoder();

async function deck(name: string): Promise<Uint8Array> {
  const d = (await generateCorpus()).find((x) => x.name === name);
  if (!d) throw new Error(`no deck ${name}`);
  return d.bytes;
}

/** Rebuild a ZIP, transforming text of selected entries; return null from fn to drop one. */
function rebuild(bytes: Uint8Array, fn: (name: string, text: string) => string | null): Uint8Array {
  const out = [];
  for (const e of readZip(bytes)) {
    const t = fn(e.name, dec.decode(inflateEntry(e)));
    if (t !== null) out.push(deflateEntry(e.name, enc.encode(t)));
  }
  return writeZip(out);
}

function code(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    if (e instanceof PptxError) return e.code;
    throw e;
  }
  return undefined;
}

describe('corpus decks', () => {
  it('generates all eight decks', async () => {
    const names = (await generateCorpus()).map((d) => d.name);
    expect(names).toEqual([
      'text-basic',
      'notes-10',
      'table',
      'charts',
      'images',
      'layout-4x3',
      'scripts',
      'master',
    ]);
  });

  it('every deck opens as pptx', async () => {
    for (const d of await generateCorpus()) {
      const pkg = openPackage(d.bytes);
      expect(pkg.kind, d.name).toBe('pptx');
      expect(pkg.mainPart).toBe('/ppt/presentation.xml');
      expect(pkg.listParts()).toContain('/ppt/slides/slide1.xml');
      expect(pkg.listParts()).not.toContain('/[Content_Types].xml');
      expect(pkg.listParts()).not.toContain('[Content_Types].xml');
      expect(pkg.contentType('/ppt/slides/slide1.xml')).toBe(SLIDE_CT);
      expect(pkg.getXml('/ppt/presentation.xml').root.name).toBe('p:presentation');
    }
  });

  it('notes-10 has 10 slides each with a notesSlide', async () => {
    const pkg = openPackage(await deck('notes-10'));
    const slides = pkg
      .relationships('/ppt/presentation.xml')
      .filter((r) => r.type === `${REL}/slide`);
    expect(slides).toHaveLength(10);
    for (const s of slides) {
      const target = pkg.resolve('/ppt/presentation.xml', s) as string;
      const rels = pkg.relationships(target);
      expect(rels.some((r) => r.type === `${REL}/notesSlide`)).toBe(true);
    }
  });

  it('images deck slide rels resolve to media parts', async () => {
    const pkg = openPackage(await deck('images'));
    const imgs = pkg
      .relationships('/ppt/slides/slide1.xml')
      .filter((r) => r.type === `${REL}/image`);
    expect(imgs.length).toBe(2);
    for (const r of imgs) {
      const t = pkg.resolve('/ppt/slides/slide1.xml', r) as string;
      expect(t.startsWith('/ppt/media/')).toBe(true);
      expect(pkg.hasPart(t)).toBe(true);
    }
  });

  it('charts embed workbooks', async () => {
    const pkg = openPackage(await deck('charts'));
    expect(pkg.listParts().some((p) => p.startsWith('/ppt/embeddings/'))).toBe(true);
  });

  it('relationships("/") are the package rels; missing rels part is empty', async () => {
    const pkg = openPackage(await deck('text-basic'));
    expect(pkg.relationships('/').some((r) => r.type === `${REL}/officeDocument`)).toBe(true);
    expect(pkg.relationships('/ppt/media/none.png')).toEqual([]);
  });

  it('resolve returns null for external rels', async () => {
    const pkg = openPackage(await deck('text-basic'));
    expect(
      pkg.resolve('/ppt/slides/slide1.xml', {
        id: 'x',
        type: `${REL}/hyperlink`,
        target: 'https://example.com',
        targetMode: 'External',
      }),
    ).toBeNull();
  });
});

describe('read accessors', () => {
  it('getBytes is cached, getXml is cached, case-insensitive hasPart', async () => {
    const pkg = openPackage(await deck('text-basic'));
    expect(pkg.hasPart('/PPT/PRESENTATION.XML')).toBe(true);
    expect(pkg.hasPart('/nope.xml')).toBe(false);
    expect(pkg.getBytes('/ppt/presentation.xml')).toBe(pkg.getBytes('/PPT/presentation.xml'));
    expect(pkg.getXml('/ppt/presentation.xml')).toBe(pkg.getXml('/ppt/presentation.xml'));
    expect(pkg.contentType('/nope.zzz')).toBeUndefined();
  });

  it('missing part -> PART_NOT_FOUND', async () => {
    const pkg = openPackage(await deck('text-basic'));
    expect(code(() => pkg.getBytes('/nope.xml'))).toBe(ErrorCode.PART_NOT_FOUND);
    expect(code(() => pkg.getXml('/nope.xml'))).toBe(ErrorCode.PART_NOT_FOUND);
  });

  it('does not mutate input', async () => {
    const bytes = (await deck('text-basic')).slice();
    const copy = bytes.slice();
    openPackage(bytes).getBytes('/ppt/presentation.xml');
    expect(bytes).toEqual(copy);
  });
});

describe('kinds', () => {
  const variants: Array<[string, string]> = [
    ['pptm', 'application/vnd.ms-powerpoint.presentation.macroEnabled.main+xml'],
    ['potx', 'application/vnd.openxmlformats-officedocument.presentationml.template.main+xml'],
    ['ppsx', 'application/vnd.openxmlformats-officedocument.presentationml.slideshow.main+xml'],
  ];
  for (const [kind, ct] of variants) {
    it(`content type -> ${kind}`, async () => {
      const bytes = rebuild(await deck('text-basic'), (n, t) =>
        n === '[Content_Types].xml' ? t.replace(MAIN_PPTX, ct) : t,
      );
      expect(openPackage(bytes).kind).toBe(kind);
    });
  }

  it('unknown main content type -> UNSUPPORTED_FORMAT', async () => {
    const bytes = rebuild(await deck('text-basic'), (n, t) =>
      n === '[Content_Types].xml' ? t.replace(MAIN_PPTX, 'application/vnd.ms-excel') : t,
    );
    expect(code(() => openPackage(bytes))).toBe(ErrorCode.UNSUPPORTED_FORMAT);
  });
});

describe('hostile packages', () => {
  it('missing [Content_Types].xml', async () => {
    const bytes = rebuild(await deck('text-basic'), (n, t) =>
      n === '[Content_Types].xml' ? null : t,
    );
    expect(code(() => openPackage(bytes))).toBe(ErrorCode.MISSING_CONTENT_TYPES);
  });

  it('missing officeDocument relationship', async () => {
    const bytes = rebuild(await deck('text-basic'), (n, t) =>
      n === '_rels/.rels' ? t.replace(`${REL}/officeDocument`, `${REL}/other`) : t,
    );
    expect(code(() => openPackage(bytes))).toBe(ErrorCode.MISSING_MAIN_PART);
  });

  it('officeDocument target missing', async () => {
    const bytes = rebuild(await deck('text-basic'), (n, t) =>
      n === '_rels/.rels' ? t.replace('ppt/presentation.xml', 'ppt/gone.xml') : t,
    );
    expect(code(() => openPackage(bytes))).toBe(ErrorCode.MISSING_MAIN_PART);
  });

  it('strict root relationship type', async () => {
    const bytes = rebuild(await deck('text-basic'), (n, t) =>
      n === '_rels/.rels'
        ? t.replace(
            `${REL}/officeDocument`,
            'http://purl.oclc.org/ooxml/officeDocument/relationships/officeDocument',
          )
        : t,
    );
    expect(code(() => openPackage(bytes))).toBe(ErrorCode.STRICT_OOXML);
  });

  it('strict namespaces on the main part', async () => {
    const bytes = rebuild(await deck('text-basic'), (n, t) =>
      n === 'ppt/presentation.xml'
        ? t.replace(
            'http://schemas.openxmlformats.org/presentationml/2006/main',
            'http://purl.oclc.org/ooxml/presentationml/main',
          )
        : t,
    );
    expect(code(() => openPackage(bytes))).toBe(ErrorCode.STRICT_OOXML);
  });

  it('CFB buffers', () => {
    const sig = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
    const legacy = new Uint8Array(512);
    legacy.set(sig);
    expect(code(() => openPackage(legacy))).toBe(ErrorCode.LEGACY_PPT);
    const encrypted = new Uint8Array(1024);
    encrypted.set(sig);
    encrypted.set(
      Array.from('EncryptionInfo').flatMap((c) => [c.charCodeAt(0), 0]),
      600,
    );
    expect(code(() => openPackage(encrypted))).toBe(ErrorCode.ENCRYPTED);
  });

  it('not a zip', () => {
    expect(code(() => openPackage(new Uint8Array([1, 2, 3])))).toBe(ErrorCode.NOT_ZIP);
  });

  it('DOCTYPE in presentation.xml surfaces at getXml', async () => {
    const bytes = rebuild(await deck('text-basic'), (n, t) =>
      n === 'ppt/presentation.xml'
        ? t.replace(/(<\?xml[^>]*\?>\s*)?/, (m) => `${m}<!DOCTYPE x [<!ENTITY a "b">]>`)
        : t,
    );
    expect(code(() => openPackage(bytes))).toBe(ErrorCode.XML_DOCTYPE_FORBIDDEN);
  });

  it('DOCTYPE in a non-main part surfaces at getXml', async () => {
    const bytes = rebuild(await deck('text-basic'), (n, t) =>
      n === 'ppt/slides/slide1.xml' ? `<!DOCTYPE x>${t}` : t,
    );
    const pkg = openPackage(bytes);
    expect(code(() => pkg.getXml('/ppt/slides/slide1.xml'))).toBe(ErrorCode.XML_DOCTYPE_FORBIDDEN);
  });

  it('respects custom limits', async () => {
    const bytes = await deck('text-basic');
    expect(
      code(() =>
        openPackage(bytes, {
          limits: {
            maxEntries: 2,
            maxTotalUncompressed: 1e9,
            maxEntryUncompressed: 1e9,
            maxRatio: 200,
            ratioCheckMinSize: 1e6,
          },
        }),
      ),
    ).toBe(ErrorCode.ZIP_TOO_MANY_ENTRIES);
  });
});
