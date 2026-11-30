import { describe, expect, it } from 'vitest';
import { PptxError } from '../src/errors.js';
import {
  decodePartName,
  partKey,
  relsPartFor,
  resolveTarget,
  zipNameFor,
} from '../src/opc/names.js';
import {
  contentTypeOf,
  ensureDefault,
  parseContentTypes,
  removeOverride,
  serializeContentTypes,
  setOverride,
} from '../src/opc/content-types.js';
import { addRel, parseRels, removeRel, serializeRels } from '../src/opc/rels.js';

const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
const dec = (b: Uint8Array): string => new TextDecoder().decode(b);

const CT = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/></Types>`;
const RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://t/slide" Target="slides/slide1.xml"/><Relationship Id="rId7" Type="http://t/hyperlink" Target="https://example.com/a b" TargetMode="External"/></Relationships>`;

describe('part names', () => {
  it('normalizes and decodes', () => {
    expect(decodePartName('ppt/media/my%20image.png')).toBe('/ppt/media/my image.png');
    expect(decodePartName('/a/b')).toBe('/a/b');
  });
  it('collapses empty and dot segments', () => {
    expect(decodePartName('a//b')).toBe('/a/b');
    expect(decodePartName('a/./b')).toBe('/a/b');
  });
  it('leaves malformed percent sequences undecoded', () => {
    expect(decodePartName('a/%E0%A4%A.xml')).toBe('/a/%E0%A4%A.xml');
  });
  it('zipNameFor percent-encodes and strips the slash', () => {
    expect(zipNameFor('/ppt/a.xml')).toBe('ppt/a.xml');
    expect(zipNameFor('ppt/a.xml')).toBe('ppt/a.xml');
    expect(zipNameFor('/ppt/media/my img.png')).toBe('ppt/media/my%20img.png');
    expect(zipNameFor('/ppt/p%41.xml')).toBe('ppt/p%2541.xml');
  });
  it('zipNameFor rejects unencodable names', () => {
    expect(() => zipNameFor('/a/\ud800.xml')).toThrow(PptxError);
  });
  it('partKey does not decode', () => {
    expect(partKey('/A/p%41.XML')).toBe('/a/p%41.xml');
  });
  it('relsPartFor', () => {
    expect(relsPartFor('/ppt/slides/slide1.xml')).toBe('/ppt/slides/_rels/slide1.xml.rels');
    expect(relsPartFor('/')).toBe('/_rels/.rels');
    expect(relsPartFor('/a.xml')).toBe('/_rels/a.xml.rels');
  });
  it('resolveTarget relative, absolute, encoded', () => {
    const src = '/ppt/slides/slide1.xml';
    expect(resolveTarget(src, '../media/image1.png')).toBe('/ppt/media/image1.png');
    expect(resolveTarget(src, '/ppt/slides/slide2.xml')).toBe('/ppt/slides/slide2.xml');
    expect(resolveTarget(src, '../media/my%20image.png')).toBe('/ppt/media/my image.png');
    expect(resolveTarget(src, 'slide2.xml#frag')).toBe('/ppt/slides/slide2.xml');
    expect(resolveTarget(src, '../../../../x.xml')).toBe('/x.xml');
    expect(resolveTarget('/', 'ppt/presentation.xml')).toBe('/ppt/presentation.xml');
  });
});

describe('content types', () => {
  it('finds default case-insensitively on extension', () => {
    const ct = parseContentTypes(enc(CT));
    expect(contentTypeOf(ct, '/ppt/media/image1.JPEG')).toBe('image/jpeg');
    expect(contentTypeOf(ct, '/ppt/media/image1.bin')).toBeUndefined();
    expect(contentTypeOf(ct, '/noext')).toBeUndefined();
  });
  it('override wins, case-insensitive part name', () => {
    const ct = parseContentTypes(enc(CT));
    expect(contentTypeOf(ct, '/PPT/Presentation.xml')).toMatch(/presentation\.main\+xml$/);
    setOverride(ct, '/ppt/presentation.xml', 'x/y');
    expect(contentTypeOf(ct, '/ppt/presentation.xml')).toBe('x/y');
  });
  it('mutations edit doc and round-trip', () => {
    const ct = parseContentTypes(enc(CT));
    setOverride(ct, '/ppt/slides/slide1.xml', 'a/b');
    setOverride(ct, '/ppt/slides/slide1.xml', 'a/c');
    ensureDefault(ct, 'PNG', 'image/png');
    ensureDefault(ct, 'png', 'image/other');
    removeOverride(ct, '/ppt/presentation.xml');
    removeOverride(ct, '/nothing.xml');
    const out = dec(serializeContentTypes(ct));
    const back = parseContentTypes(enc(out));
    expect(back.overrides.size).toBe(1);
    expect(contentTypeOf(back, '/ppt/slides/slide1.xml')).toBe('a/c');
    expect(back.defaults.get('png')).toBe('image/png');
    expect(out.indexOf('jpeg')).toBeLessThan(out.indexOf('xml"'));
    expect(out).not.toContain('presentation.xml');
  });
  it('unchanged round trip is byte identical', () => {
    expect(dec(serializeContentTypes(parseContentTypes(enc(CT))))).toBe(CT);
  });
  it('rejects wrong root', () => {
    expect(() => parseContentTypes(enc('<a/>'))).toThrow(PptxError);
  });
});

describe('relationships', () => {
  it('parses with default Internal mode', () => {
    const rp = parseRels(enc(RELS));
    expect(rp.rels).toEqual([
      { id: 'rId1', type: 'http://t/slide', target: 'slides/slide1.xml', targetMode: 'Internal' },
      {
        id: 'rId7',
        type: 'http://t/hyperlink',
        target: 'https://example.com/a b',
        targetMode: 'External',
      },
    ]);
  });
  it('unchanged round trip is byte identical', () => {
    expect(dec(serializeRels(parseRels(enc(RELS))))).toBe(RELS);
  });
  it('addRel uses max+1 and removeRel removes', () => {
    const rp = parseRels(enc(RELS));
    expect(addRel(rp, 'http://t/img', '../media/a.png')).toBe('rId8');
    expect(addRel(rp, 'http://t/h', 'https://x.org/?a=1&b=2', 'External')).toBe('rId9');
    removeRel(rp, 'rId1');
    removeRel(rp, 'rId404');
    const back = parseRels(serializeRels(rp));
    expect(back.rels.map((r) => r.id)).toEqual(['rId7', 'rId8', 'rId9']);
    expect(back.rels[0]?.target).toBe('https://example.com/a b');
    expect(back.rels[2]?.target).toBe('https://x.org/?a=1&b=2');
    expect(back.rels[1]?.targetMode).toBe('Internal');
  });
  it('addRel on empty rels gives rId1', () => {
    const rp = parseRels(
      enc('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>'),
    );
    expect(addRel(rp, 't', 'x')).toBe('rId1');
  });
  it('rejects wrong root', () => {
    expect(() => parseRels(enc('<a/>'))).toThrow(PptxError);
  });
});
