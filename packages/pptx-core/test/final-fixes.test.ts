import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LIMITS,
  ErrorCode,
  PptxError,
  openPackage,
  verifyPackage,
  writePackage,
} from '../src/index.js';
import { addPart, addRelationship, removeRelationship, setPartBytes } from '../src/internal.js';
import { readZip } from '../src/zip/read.js';
import { deflateEntry, writeZip } from '../src/zip/write.js';
import { buildZip } from './helpers/zip-builder.js';

const e = (s: string): Uint8Array => new TextEncoder().encode(s);
const MAIN = 'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml';
const CT = `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="${MAIN}"/><Default Extension="png" ContentType="image/png"/></Types>`;
const rels = (t: string): string =>
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="${t}"/></Relationships>`;
const P = '<p:presentation xmlns:p="x"/>';

const mk = (target: string, partZipName: string): Uint8Array =>
  buildZip([
    { name: '[Content_Types].xml', data: e(CT) },
    { name: '_rels/.rels', data: e(rels(target)) },
    { name: partZipName, data: e(P) },
  ]);

function code(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (err) {
    if (err instanceof PptxError) return err.code;
    throw err;
  }
  return undefined;
}

describe('single decoding boundary', () => {
  it('a rels target that decodes to a missing part is MISSING_MAIN_PART, not a TypeError', () => {
    expect(code(() => openPackage(mk('ppt/pres%2541.xml', 'ppt/presA.xml')))).toBe(
      ErrorCode.MISSING_MAIN_PART,
    );
  });

  it('a part literally named with %41 opens, verifies, and round-trips', () => {
    const z = mk('ppt/p%2541.xml', 'ppt/p%2541.xml');
    const pkg = openPackage(z);
    expect(pkg.mainPart).toBe('/ppt/p%41.xml');
    expect(pkg.listParts()).toContain('/ppt/p%41.xml');
    expect(pkg.hasPart('/ppt/p%41.xml')).toBe(true);
    expect(pkg.hasPart('/ppt/pA.xml')).toBe(false);
    expect(pkg.contentType('/ppt/p%41.xml')).toBe(MAIN);
    expect(verifyPackage(z).problems).toEqual([]);

    setPartBytes(pkg, pkg.mainPart, e(P));
    const out = writePackage(pkg);
    const again = openPackage(out);
    expect(again.mainPart).toBe('/ppt/p%41.xml');
    expect(readZip(out).map((x) => x.name)).toContain('ppt/p%2541.xml');
    expect(verifyPackage(out).problems).toEqual([]);
  });

  it('content-type overrides use decoded part names', () => {
    const ct = CT.replace(
      '</Types>',
      `<Override PartName="/ppt/p%2541.xml" ContentType="text/x-special"/></Types>`,
    );
    const z = buildZip([
      { name: '[Content_Types].xml', data: e(ct) },
      { name: '_rels/.rels', data: e(rels('ppt/q.xml')) },
      { name: 'ppt/q.xml', data: e(P) },
      { name: 'ppt/p%2541.xml', data: e('x') },
    ]);
    expect(openPackage(z).contentType('/ppt/p%41.xml')).toBe('text/x-special');
  });
});

describe('addPart names', () => {
  const base = (): ReturnType<typeof openPackage> => openPackage(mk('ppt/p.xml', 'ppt/p.xml'));

  it('encodes ZIP names and decodes on reopen', () => {
    const pkg = base();
    addPart(pkg, '/ppt/media/my img.png', e('x'), 'image/png');
    const out = writePackage(pkg);
    expect(readZip(out).map((x) => x.name)).toContain('ppt/media/my%20img.png');
    const again = openPackage(out);
    expect(again.listParts()).toContain('/ppt/media/my img.png');
    expect(again.getBytes('/ppt/media/my img.png')).toEqual(e('x'));
  });

  it('rejects special names', () => {
    const pkg = base();
    for (const n of ['/[Content_Types].xml', '/[content_types].XML', '', '/', '/ppt/a.rels']) {
      expect(code(() => addPart(pkg, n, e('x'), 'text/plain'))).toBe(ErrorCode.ZIP_UNSAFE_PATH);
    }
    addPart(pkg, '/ppt/_rels/ok.xml.rels', e('<Relationships/>'), 'text/plain');
  });
});

describe('zip writer limits', () => {
  it('rejects names over 65535 bytes', () => {
    const long = 'a'.repeat(65_536);
    expect(code(() => writeZip([deflateEntry(long, e('x'))]))).toBe(
      ErrorCode.ZIP_TOO_LARGE_TO_WRITE,
    );
    expect(() => writeZip([deflateEntry('a'.repeat(65_535), e('x'))])).not.toThrow();
  });
  it('rejects entries whose compressedSize disagrees with data', () => {
    const en = deflateEntry('a', e('hello'));
    expect(code(() => writeZip([{ ...en, compressedSize: en.compressedSize + 1 }]))).toBe(
      ErrorCode.ZIP_CORRUPT,
    );
  });
});

describe('verifyPackage options', () => {
  it('passes limits through to open', () => {
    const z = mk('ppt/p.xml', 'ppt/p.xml');
    expect(
      code(() => verifyPackage(z, undefined, { limits: { ...DEFAULT_LIMITS, maxEntries: 1 } })),
    ).toBe(ErrorCode.ZIP_TOO_MANY_ENTRIES);
  });
});

describe('DEFAULT_LIMITS', () => {
  it('is frozen', () => {
    expect(Object.isFrozen(DEFAULT_LIMITS)).toBe(true);
    expect(() => {
      (DEFAULT_LIMITS as { maxEntries: number }).maxEntries = 1;
    }).toThrow(TypeError);
  });
});

describe('failed removeRelationship', () => {
  it('leaves the rels part clean', () => {
    const z = mk('ppt/p.xml', 'ppt/p.xml');
    const baseline = writePackage(openPackage(z));
    const pkg = openPackage(z);
    expect(code(() => removeRelationship(pkg, '/', 'rId99'))).toBe(ErrorCode.PART_NOT_FOUND);
    expect(writePackage(pkg)).toEqual(baseline);
    expect(code(() => removeRelationship(pkg, '/ppt/p.xml', 'rId1'))).toBe(
      ErrorCode.PART_NOT_FOUND,
    );
    expect(writePackage(pkg)).toEqual(baseline);
    // still usable
    addRelationship(pkg, '/', 'http://t', 'x.xml');
    expect(writePackage(pkg)).not.toEqual(baseline);
  });
});
