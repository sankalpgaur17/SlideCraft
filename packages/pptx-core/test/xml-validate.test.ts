import { describe, expect, it } from 'vitest';
import { parseXml } from '../src/xml/parse.js';
import { serializeXml, serializeXmlBytes } from '../src/xml/serialize.js';
import type { XmlDocument, XmlElement, XmlNode } from '../src/xml/tree.js';
import { PptxError } from '../src/index.js';

function doc(): XmlDocument {
  return parseXml('<?xml version="1.0"?><r a="1"><c/></r>');
}
function withChild(node: XmlNode): XmlDocument {
  const d = doc();
  d.root.children.push(node);
  return d;
}
function withText(value: string): XmlDocument {
  return withChild({ type: 'text', value });
}
function expectInvalid(d: XmlDocument): void {
  let err: unknown;
  try {
    serializeXml(d);
  } catch (e) {
    err = e;
  }
  expect(err).toBeInstanceOf(PptxError);
  const pe = err as PptxError;
  expect(pe.code).toBe('XML_INVALID_CONTENT');
  expect(typeof pe.detail?.reason).toBe('string');
  expect(typeof pe.detail?.path).toBe('string');
}

describe('serializer validation', () => {
  it.each([
    ['comment with --', { type: 'comment', value: 'a--b' }],
    ['comment ending -', { type: 'comment', value: 'a-' }],
    ['cdata with ]]>', { type: 'cdata', value: 'x]]>y' }],
    ['pi body with ?>', { type: 'pi', target: 't', body: 'a?>b' }],
    ['pi bad target', { type: 'pi', target: 'xml', body: '' }],
    ['pi target with space', { type: 'pi', target: 'a b', body: '' }],
    ['text U+0001', { type: 'text', value: 'a\u0001b' }],
    ['text U+FFFE', { type: 'text', value: 'a￾b' }],
    ['text lone surrogate', { type: 'text', value: 'a\uD800b' }],
    ['text lone low surrogate', { type: 'text', value: 'a\uDC00' }],
    ['cdata U+0001', { type: 'cdata', value: '\u0001' }],
    ['comment U+0001', { type: 'comment', value: '\u0001' }],
  ] as Array<[string, XmlNode]>)('rejects %s', (_n, node) => {
    expectInvalid(withChild(node));
  });

  it('rejects an attribute value with NUL', () => {
    const d = doc();
    d.root.attrs.push(['b', 'x\u0000y']);
    expectInvalid(d);
  });
  it('rejects bad element and attribute names', () => {
    const d = doc();
    (d.root.children[0] as XmlElement).name = '1bad';
    expectInvalid(d);
    const d2 = doc();
    d2.root.attrs.push(['a b', 'v']);
    expectInvalid(d2);
    const d3 = doc();
    d3.root.name = 'a:b:c';
    expectInvalid(d3);
    const d4 = doc();
    d4.root.name = '';
    expectInvalid(d4);
  });
  it('reports the element path', () => {
    const d = doc();
    (d.root.children[0] as XmlElement).attrs.push(['x', '\u0001']);
    try {
      serializeXml(d);
      expect.unreachable();
    } catch (e) {
      expect((e as PptxError).detail?.path).toBe('/r/c');
    }
  });
  it('throws from serializeXmlBytes too', () => {
    expect(() => serializeXmlBytes(withText('\u0001'))).toThrow(PptxError);
  });
  it('accepts valid content unchanged', () => {
    const d = withText('tab\t lf\n cr\r 😀 नमस्ते é');
    d.root.attrs.push(['ns:b', 'v\t\n\r😀']);
    const out = serializeXml(d);
    expect(out).toContain('😀 नमस्ते é');
    expect(out).toContain('ns:b="v&#x9;&#xA;&#xD;😀"');
    const d2 = withChild({ type: 'comment', value: ' ok - fine ' });
    expect(serializeXml(d2)).toContain('<!-- ok - fine -->');
  });
});
