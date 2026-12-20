import { ErrorCode, PptxError } from '../errors.js';
import { parseXmlBytesCached } from '../xml/parse-cache.js';
import { serializeXmlBytes } from '../xml/serialize.js';
import type { XmlDocument, XmlElement } from '../xml/tree.js';

export interface Relationship {
  id: string;
  type: string;
  target: string;
  targetMode: 'Internal' | 'External';
}

export interface RelsPart {
  rels: Relationship[];
  doc: XmlDocument;
}

const attr = (el: XmlElement, name: string): string | undefined =>
  el.attrs.find(([k]) => k === name)?.[1];

const relElements = (doc: XmlDocument): XmlElement[] =>
  doc.root.children.filter(
    (c): c is XmlElement => c.type === 'element' && c.name === 'Relationship',
  );

export function parseRels(bytes: Uint8Array): RelsPart {
  const doc = parseXmlBytesCached(bytes);
  if (doc.root.name !== 'Relationships') {
    throw new PptxError(ErrorCode.XML_MALFORMED, 'relationships part has no <Relationships> root');
  }
  const rels: Relationship[] = [];
  for (const el of relElements(doc)) {
    const id = attr(el, 'Id');
    const type = attr(el, 'Type');
    const target = attr(el, 'Target');
    if (id === undefined || type === undefined || target === undefined) continue;
    rels.push({
      id,
      type,
      target,
      targetMode: attr(el, 'TargetMode') === 'External' ? 'External' : 'Internal',
    });
  }
  return { rels, doc };
}

export function addRel(
  rp: RelsPart,
  type: string,
  target: string,
  mode: 'Internal' | 'External' = 'Internal',
): string {
  let max = 0;
  for (const r of rp.rels) {
    const m = /^rId(\d+)$/.exec(r.id);
    if (m?.[1] !== undefined) max = Math.max(max, Number(m[1]));
  }
  const id = `rId${max + 1}`;
  const attrs: Array<[string, string]> = [
    ['Id', id],
    ['Type', type],
    ['Target', target],
  ];
  if (mode === 'External') attrs.push(['TargetMode', 'External']);
  rp.doc.root.children.push({
    type: 'element',
    name: 'Relationship',
    attrs,
    children: [],
    selfClosing: true,
  });
  rp.rels.push({ id, type, target, targetMode: mode });
  return id;
}

export function removeRel(rp: RelsPart, id: string): void {
  rp.doc.root.children = rp.doc.root.children.filter(
    (c) => !(c.type === 'element' && c.name === 'Relationship' && attr(c, 'Id') === id),
  );
  rp.rels = rp.rels.filter((r) => r.id !== id);
}

export function serializeRels(rp: RelsPart): Uint8Array {
  return serializeXmlBytes(rp.doc);
}

export function setRelTarget(rp: RelsPart, id: string, target: string): void {
  for (const c of rp.doc.root.children)
    if (c.type === 'element' && c.name === 'Relationship' && attr(c, 'Id') === id) {
      const a = c.attrs.find(([k]) => k === 'Target');
      if (a) a[1] = target;
    }
  for (const r of rp.rels) if (r.id === id) r.target = target;
}
