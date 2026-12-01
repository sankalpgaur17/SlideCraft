import { describe, expect, it } from 'vitest';
import { NS, nsView } from '../src/model/ns.js';
import { parseXml } from '../src/xml/parse.js';
import type { XmlElement } from '../src/xml/tree.js';

describe('nsView', () => {
  const doc = parseXml(
    `<x:root xmlns:x="${NS.P}" xmlns:d="${NS.A}"><x:sp><d:t>hi</d:t></x:sp><x:sp xmlns:x="urn:other"/></x:root>`,
  );
  const v = nsView(doc);
  const root = doc.root;

  it('resolves prefixes through scope, honouring rebinding', () => {
    expect(v.is(root, NS.P, 'root')).toBe(true);
    expect(v.uri(root)).toBe(NS.P);
    expect(v.local(root)).toBe('root');
    expect(v.children(root, NS.P, 'sp')).toHaveLength(1);
    expect(v.children(root).length).toBe(2);
    const sp = v.child(root, NS.P, 'sp')!;
    expect(v.text(v.child(sp, NS.A, 't')!)).toBe('hi');
    expect(v.text(root)).toBe('hi');
    expect(v.prefixUri(sp, 'd')).toBe(NS.A);
    expect(v.prefixUri(sp, 'zz')).toBeNull();
    const other = root.children[1] as XmlElement;
    expect(v.uri(other)).toBe('urn:other');
    expect(v.child(root, NS.A, 'nope')).toBeUndefined();
  });

  it('reads attributes by local name and namespace', () => {
    const d = parseXml(`<p:sldId xmlns:p="${NS.P}" xmlns:r="${NS.R}" id="256" r:id="rId2"/>`);
    const w = nsView(d);
    expect(w.attr(d.root, 'id')).toBe('256');
    expect(w.attr(d.root, 'id', NS.R)).toBe('rId2');
    expect(w.attr(d.root, 'id', NS.A)).toBeUndefined();
    expect(w.attr(d.root, 'missing')).toBeUndefined();
  });

  it('resolves the default namespace and unbinding', () => {
    const d = parseXml(`<root xmlns="${NS.P}"><a xmlns=""><b/></a><c/></root>`);
    const w = nsView(d);
    expect(w.is(d.root, NS.P, 'root')).toBe(true);
    const a = d.root.children[0] as XmlElement;
    expect(w.uri(a)).toBeNull();
    expect(w.uri(a.children[0] as XmlElement)).toBeNull();
    expect(w.uri(d.root.children[1] as XmlElement)).toBe(NS.P);
  });

  it('tracks parents', () => {
    const sp = v.child(root, NS.P, 'sp')!;
    expect(v.parent(sp)).toBe(root);
    expect(v.parent(root)).toBeUndefined();
  });

  it('caches one view per document', () => {
    expect(nsView(doc)).toBe(v);
  });

  it('handles deep documents iteratively', () => {
    const d = parseXml('<a>'.repeat(500) + '</a>'.repeat(500));
    expect(nsView(d).uri(d.root)).toBeNull();
  });
});
