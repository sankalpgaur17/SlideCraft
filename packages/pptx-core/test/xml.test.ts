import { describe, expect, it } from 'vitest';
import { PptxError } from '../src/errors.js';
import { MAX_XML_DEPTH, parseXml, parseXmlBytes } from '../src/xml/parse.js';
import { serializeXml, serializeXmlBytes } from '../src/xml/serialize.js';
import type { XmlElement } from '../src/xml/tree.js';

const rt = (s: string): string => serializeXml(parseXml(s));

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    return e instanceof PptxError ? e.code : 'RAW';
  }
  return undefined;
}

describe('xml round trip', () => {
  it('preserves a PowerPoint-style document byte for byte', () => {
    const s =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' +
      '<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" mc:Ignorable="x" b="1" a="2">' +
      '<mc:AlternateContent><mc:Choice Requires="x"><x:foo xmlns:x="urn:x" k="v"/></mc:Choice><mc:Fallback/></mc:AlternateContent>' +
      '<p:cSld><p:spTree/></p:cSld></p:sld>\n';
    const doc = parseXml(s);
    expect(doc.prolog).toContain('standalone="yes"');
    expect(doc.root.attrs.map(([k]) => k).slice(-2)).toEqual(['b', 'a']);
    expect(serializeXml(doc)).toBe(s);
  });

  it('preserves order and whitespace text nodes', () => {
    const s = '<a:p><a:r><a:t> x </a:t></a:r><a:r/></a:p>';
    expect(rt(s)).toBe(s);
  });

  it('round-trips comments, PIs, CDATA and prolog/epilog comments', () => {
    const s =
      '<?xml version="1.0"?>\n<!-- pre --><r><!--c--><?t body?><?empty?><![CDATA[a<b]]>x</r><!-- post -->\n';
    const doc = parseXml(s);
    expect(doc.epilog).toBe('<!-- post -->\n');
    expect(rt(s)).toBe(s);
  });

  it('keeps non-ASCII text, BOM and character references', () => {
    const s = '﻿<r><a:t>नमस्ते مرحبا 😀</a:t><a:t>a&#xA;b</a:t></r>';
    const doc = parseXml(s);
    expect(doc.bom).toBe(true);
    const out = serializeXml(doc);
    expect(out.charCodeAt(0)).toBe(0xfeff);
    const again = parseXml(out);
    const texts = (d: typeof doc) =>
      (d.root.children as XmlElement[]).map((c) => (c.children[0] as { value: string }).value);
    expect(texts(again)).toEqual(['नमस्ते مرحبا 😀', 'a\nb']);
    expect(texts(again)).toEqual(texts(doc));
  });

  it('escapes attributes and text', () => {
    const doc = parseXml('<r a="x"/>');
    doc.root.attrs[0] = ['a', '&<>"\t\n\r'];
    doc.root.selfClosing = false;
    doc.root.children.push({ type: 'text', value: '&<>\r' });
    const out = serializeXml(doc);
    expect(out).toBe('<r a="&amp;&lt;>&quot;&#x9;&#xA;&#xD;">&amp;&lt;&gt;&#xD;</r>');
    const back = parseXml(out);
    expect(back.root.attrs[0]).toEqual(['a', '&<>"\t\n\r']);
  });

  it('round-trips mutations', () => {
    const doc = parseXml('<r><a/></r>');
    doc.root.children.push({
      type: 'element',
      name: 'p:new',
      attrs: [['k', 'v']],
      children: [],
      selfClosing: true,
    });
    const back = parseXml(serializeXml(doc));
    expect((back.root.children[1] as XmlElement).name).toBe('p:new');
  });

  it('round-trips through bytes', () => {
    const s = '<r>é</r>';
    expect(serializeXmlBytes(parseXmlBytes(new TextEncoder().encode(s)))).toEqual(
      new TextEncoder().encode(s),
    );
  });
});

describe('xml hardening', () => {
  it('rejects DOCTYPE with entities', () => {
    expect(codeOf(() => parseXml('<!DOCTYPE x [<!ENTITY e "boom">]><x>&e;</x>'))).toBe(
      'XML_DOCTYPE_FORBIDDEN',
    );
    expect(codeOf(() => parseXml('<?xml version="1.0"?><!DOCTYPE x><x/>'))).toBe(
      'XML_DOCTYPE_FORBIDDEN',
    );
  });

  it('rejects undefined entities and mismatched tags', () => {
    expect(codeOf(() => parseXml('<x>&e;</x>'))).toBe('XML_MALFORMED');
    expect(codeOf(() => parseXml('<a><b></a>'))).toBe('XML_MALFORMED');
    try {
      parseXml('<a><b></a>');
    } catch (e) {
      expect((e as PptxError).detail?.reason).toEqual(expect.any(String));
    }
  });

  it('rejects empty input and invalid UTF-8', () => {
    expect(codeOf(() => parseXml(''))).toBe('XML_MALFORMED');
    expect(codeOf(() => parseXmlBytes(new Uint8Array([0x3c, 0xff, 0xfe])))).toBe('XML_MALFORMED');
  });

  it('handles unterminated prolog constructs without escaping raw errors', () => {
    expect(codeOf(() => parseXml('<?xml version="1.0"'))).toBe('XML_MALFORMED');
    expect(codeOf(() => parseXml('<!-- x'))).toBe('XML_MALFORMED');
  });
});

describe('xml bytes BOM', () => {
  it('keeps a UTF-8 BOM through bytes round trip', () => {
    const b = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('<r/>')]);
    const doc = parseXmlBytes(b);
    expect(doc.bom).toBe(true);
    expect(serializeXmlBytes(doc)).toEqual(b);
  });
});

describe('xml epilog and depth (fix round 1)', () => {
  it('keeps an epilog PI whose body contains <?', () => {
    const s = '<r/><?a <? ?>';
    expect(parseXml(s).epilog).toBe('<?a <? ?>');
    expect(rt(s)).toBe(s);
  });

  it('keeps epilog comments containing <? and </r>', () => {
    const s = '<r/>\n<!-- <? </r> -->\n';
    expect(parseXml(s).epilog).toBe('\n<!-- <? </r> -->\n');
    expect(rt(s)).toBe(s);
  });

  it('computes the root end in UTF-16 units with astral chars and CRLF in the root', () => {
    const s = '<?xml version="1.0"?>\n<r>😀\r\n<a t="😀"/></r><!--😀-->\n';
    const doc = parseXml(s);
    expect(doc.epilog).toBe('<!--😀-->\n');
    expect(doc.prolog).toBe('<?xml version="1.0"?>\n');
  });

  it('caps nesting depth at MAX_XML_DEPTH', () => {
    const nest = (n: number): string => '<a>'.repeat(n) + '</a>'.repeat(n);
    expect(MAX_XML_DEPTH).toBe(1000);
    expect(() => serializeXml(parseXml(nest(1000)))).not.toThrow();
    expect(codeOf(() => parseXml(nest(1001)))).toBe('XML_MALFORMED');
    expect(codeOf(() => parseXml(nest(20000)))).toBe('XML_MALFORMED');
  });
});
