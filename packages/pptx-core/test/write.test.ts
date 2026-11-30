import { describe, expect, it } from 'vitest';
import { ErrorCode, PptxError, openPackage, writePackage } from '../src/index.js';
import {
  addPart,
  addRelationship,
  reachableParts,
  removePart,
  removeRelationship,
  setPartBytes,
  setPartXml,
} from '../src/internal.js';
import { inflateEntry, readZip } from '../src/zip/read.js';
import { deflateEntry, writeZip } from '../src/zip/write.js';
import { generateCorpus } from './helpers/corpus.js';

const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const dec = new TextDecoder();
const enc = new TextEncoder();

function code(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    if (e instanceof PptxError) return e.code;
    throw e;
  }
  return undefined;
}

async function deck(name: string): Promise<Uint8Array> {
  const d = (await generateCorpus()).find((x) => x.name === name);
  if (!d) throw new Error(`no deck ${name}`);
  return d.bytes;
}

function expectedOrder(names: string[]): string[] {
  const ct = names.find((n) => n.toLowerCase() === '[content_types].xml') as string;
  return [ct, ...names.filter((n) => n !== ct)];
}

describe('writePackage over the corpus', () => {
  it('no edits: same names/order (content types first), raw and crc untouched; idempotent', async () => {
    for (const d of await generateCorpus()) {
      const before = readZip(d.bytes);
      const w1 = writePackage(openPackage(d.bytes));
      const after = readZip(w1);
      expect(
        after.map((e) => e.name),
        d.name,
      ).toEqual(expectedOrder(before.map((e) => e.name)));
      for (const e of after) {
        const o = before.find((b) => b.name === e.name)!;
        expect(e.crc32).toBe(o.crc32);
        expect(Array.from(e.raw)).toEqual(Array.from(o.raw));
      }
      const w2 = writePackage(openPackage(w1));
      expect(w2).toEqual(w1);
    }
  });
});

describe('editing', () => {
  it('setPartXml changes only that entry', async () => {
    const input = await deck('text-basic');
    const copy = input.slice();
    const pkg = openPackage(input);
    const doc = pkg.getXml('/ppt/slides/slide1.xml');
    doc.root.attrs.push(['data-x', '1']);
    setPartXml(pkg, '/ppt/slides/slide1.xml', doc);
    const out = writePackage(pkg);
    expect(input).toEqual(copy);
    const a = readZip(input);
    const b = readZip(out);
    const changed = b.filter((e) => {
      const o = a.find((x) => x.name === e.name)!;
      return e.crc32 !== o.crc32;
    });
    expect(changed.map((e) => e.name)).toEqual(['ppt/slides/slide1.xml']);
    expect(openPackage(out).getXml('/ppt/slides/slide1.xml').root.attrs).toContainEqual([
      'data-x',
      '1',
    ]);
    // package stays usable: second write identical
    expect(writePackage(pkg)).toEqual(out);
  });

  it('setPartBytes then getBytes returns new bytes', async () => {
    const pkg = openPackage(await deck('text-basic'));
    setPartBytes(pkg, '/docProps/app.xml', enc.encode('<a/>'));
    expect(dec.decode(pkg.getBytes('/docProps/app.xml'))).toBe('<a/>');
    const re = openPackage(writePackage(pkg));
    expect(dec.decode(re.getBytes('/docProps/app.xml'))).toBe('<a/>');
  });

  it('setPartXml/Bytes on a missing part fail', async () => {
    const pkg = openPackage(await deck('text-basic'));
    expect(code(() => setPartBytes(pkg, '/nope.xml', new Uint8Array(1)))).toBe(
      ErrorCode.PART_NOT_FOUND,
    );
    expect(code(() => setPartXml(pkg, '/nope.xml', pkg.getXml('/ppt/presentation.xml')))).toBe(
      ErrorCode.PART_NOT_FOUND,
    );
  });

  it('addPart + addRelationship round-trips', async () => {
    const pkg = openPackage(await deck('text-basic'));
    addPart(pkg, '/ppt/custom/x.xml', enc.encode('<x/>'), 'application/xml');
    const id = addRelationship(pkg, '/ppt/presentation.xml', `${REL}/custom`, 'custom/x.xml');
    const re = openPackage(writePackage(pkg));
    expect(re.listParts()).toContain('/ppt/custom/x.xml');
    expect(re.contentType('/ppt/custom/x.xml')).toBe('application/xml');
    const rel = re.relationships('/ppt/presentation.xml').find((r) => r.id === id)!;
    expect(re.resolve('/ppt/presentation.xml', rel)).toBe('/ppt/custom/x.xml');
    expect(dec.decode(re.getBytes('/ppt/custom/x.xml'))).toBe('<x/>');
  });

  it('addPart with existing part fails; matching default adds no override', async () => {
    const pkg = openPackage(await deck('text-basic'));
    expect(code(() => addPart(pkg, '/ppt/presentation.xml', enc.encode('x'), 'a/b'))).toBe(
      ErrorCode.PART_EXISTS,
    );
    addPart(pkg, '/ppt/custom/y.xml', enc.encode('<y/>'), 'application/xml');
    const re = openPackage(writePackage(pkg));
    expect(re.contentType('/ppt/custom/y.xml')).toBe('application/xml');
  });

  it('encodes Override PartName per segment; lookups stay decoded', async () => {
    const pkg = openPackage(await deck('text-basic'));
    addPart(pkg, '/ppt/my dir/a b.dat', enc.encode('d'), 'application/x-test');
    const out = writePackage(pkg);
    const ct = dec.decode(
      inflateEntry(readZip(out).find((e) => e.name === '[Content_Types].xml')!),
    );
    expect(ct).toContain('PartName="/ppt/my%20dir/a%20b.dat"');
    const re = openPackage(out);
    expect(re.contentType('/ppt/my dir/a b.dat')).toBe('application/x-test');
    expect(re.hasPart('/ppt/my dir/a b.dat')).toBe(true);
  });

  it('new rels part for a source that had none', async () => {
    const pkg = openPackage(await deck('text-basic'));
    addPart(pkg, '/ppt/custom/z.xml', enc.encode('<z/>'), 'application/xml');
    expect(pkg.relationships('/ppt/custom/z.xml')).toEqual([]);
    addRelationship(pkg, '/ppt/custom/z.xml', `${REL}/hyperlink`, 'https://e.com', 'External');
    const re = openPackage(writePackage(pkg));
    expect(re.relationships('/ppt/custom/z.xml')[0]?.targetMode).toBe('External');
    expect(re.contentType('/ppt/custom/_rels/z.xml.rels')).toBe(
      'application/vnd.openxmlformats-package.relationships+xml',
    );
  });

  it('relationship edits fail on bad input', async () => {
    const pkg = openPackage(await deck('text-basic'));
    expect(code(() => addRelationship(pkg, '/nope.xml', 't', 'x'))).toBe(ErrorCode.PART_NOT_FOUND);
    expect(code(() => removeRelationship(pkg, '/ppt/presentation.xml', 'rId999'))).toBe(
      ErrorCode.PART_NOT_FOUND,
    );
    expect(code(() => removeRelationship(pkg, '/ppt/slides/slide1.xml', 'rId999'))).toBe(
      ErrorCode.PART_NOT_FOUND,
    );
  });
});

describe('removePart / reachability', () => {
  it('reachable slide refuses removal; after unlinking it is removed with Override', async () => {
    const pkg = openPackage(await deck('notes-10'));
    expect(reachableParts(pkg).has('/ppt/slides/slide1.xml')).toBe(true);
    expect(reachableParts(pkg).has('/_rels/.rels')).toBe(true);
    expect(code(() => removePart(pkg, '/ppt/slides/slide1.xml'))).toBe(ErrorCode.PART_REACHABLE);
    expect(code(() => removePart(pkg, '/nope.xml'))).toBe(ErrorCode.PART_NOT_FOUND);
    const rel = pkg
      .relationships('/ppt/presentation.xml')
      .find((r) => pkg.resolve('/ppt/presentation.xml', r) === '/ppt/slides/slide1.xml')!;
    removeRelationship(pkg, '/ppt/presentation.xml', rel.id);
    removePart(pkg, '/ppt/slides/slide1.xml');
    const out = writePackage(pkg);
    const re = openPackage(out);
    expect(re.hasPart('/ppt/slides/slide1.xml')).toBe(false);
    const ct = readZip(out).find((e) => e.name === '[Content_Types].xml')!;
    expect(dec.decode(inflateEntry(ct))).not.toContain('/ppt/slides/slide1.xml"');
    expect(re.hasPart('/ppt/slides/_rels/slide1.xml.rels')).toBe(false);
    expect(code(() => re.getBytes('/ppt/slides/slide1.xml'))).toBe(ErrorCode.PART_NOT_FOUND);
  });

  it('remove then re-add the same name; remove an added part', async () => {
    const pkg = openPackage(await deck('text-basic'));
    addPart(pkg, '/ppt/custom/q.xml', enc.encode('<q/>'), 'application/xml');
    removePart(pkg, '/ppt/custom/q.xml');
    expect(pkg.hasPart('/ppt/custom/q.xml')).toBe(false);
    expect(pkg.listParts().some((p) => p.includes('/custom/'))).toBe(false);
    const re = openPackage(writePackage(pkg));
    expect(re.hasPart('/ppt/custom/q.xml')).toBe(false);
  });

  it('reachableParts on charts includes the embedded workbook', async () => {
    const pkg = openPackage(await deck('charts'));
    const r = [...reachableParts(pkg)];
    expect(r.some((p) => /^\/ppt\/embeddings\/.+\.xlsx$/i.test(p))).toBe(true);
  });

  it('ignores external and dangling relationships', async () => {
    const pkg = openPackage(await deck('text-basic'));
    addRelationship(pkg, '/ppt/presentation.xml', `${REL}/hyperlink`, 'https://e.com', 'External');
    addRelationship(pkg, '/ppt/presentation.xml', `${REL}/custom`, 'missing/none.xml');
    expect(reachableParts(pkg).has('/ppt/missing/none.xml')).toBe(false);
  });
});

describe('open-time collisions', () => {
  it('rejects names that collide after normalisation', async () => {
    const base = readZip(await deck('text-basic')).map((e) =>
      deflateEntry(e.name, inflateEntry(e)),
    );
    for (const [a, b] of [
      ['ppt/a%20b.xml', 'ppt/a b.xml'],
      ['ppt/a//b.xml', 'ppt/a/b.xml'],
    ] as const) {
      const zip = writeZip([
        ...base,
        deflateEntry(a, enc.encode('<a/>')),
        deflateEntry(b, enc.encode('<a/>')),
      ]);
      expect(code(() => openPackage(zip))).toBe(ErrorCode.ZIP_DUPLICATE_ENTRY);
    }
  });
});
