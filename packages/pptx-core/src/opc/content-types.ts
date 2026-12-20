import { ErrorCode, PptxError } from '../errors.js';
import { parseXmlBytesCached } from '../xml/parse-cache.js';
import { serializeXmlBytes } from '../xml/serialize.js';
import type { XmlDocument, XmlElement } from '../xml/tree.js';
import { canonPart, decodePartName, encodePartName, partKey } from './names.js';

export interface ContentTypes {
  /** lower-case extension -> content type */
  defaults: Map<string, string>;
  /** lower-case part name -> content type */
  overrides: Map<string, string>;
  doc: XmlDocument;
}

const attr = (el: XmlElement, name: string): string | undefined =>
  el.attrs.find(([k]) => k === name)?.[1];

const elements = (doc: XmlDocument, name: string): XmlElement[] =>
  doc.root.children.filter((c): c is XmlElement => c.type === 'element' && c.name === name);

export function parseContentTypes(bytes: Uint8Array): ContentTypes {
  const doc = parseXmlBytesCached(bytes);
  if (doc.root.name !== 'Types') {
    throw new PptxError(ErrorCode.MISSING_CONTENT_TYPES, '[Content_Types].xml has no <Types> root');
  }
  const defaults = new Map<string, string>();
  const overrides = new Map<string, string>();
  for (const el of elements(doc, 'Default')) {
    const ext = attr(el, 'Extension');
    const type = attr(el, 'ContentType');
    if (ext !== undefined && type !== undefined && !defaults.has(ext.toLowerCase())) {
      defaults.set(ext.toLowerCase(), type);
    }
  }
  for (const el of elements(doc, 'Override')) {
    const name = attr(el, 'PartName');
    const type = attr(el, 'ContentType');
    if (name !== undefined && type !== undefined && !overrides.has(partKey(decodePartName(name)))) {
      overrides.set(partKey(decodePartName(name)), type);
    }
  }
  return { defaults, overrides, doc };
}

export function contentTypeOf(ct: ContentTypes, partName: string): string | undefined {
  const k = partKey(partName);
  const o = ct.overrides.get(k);
  if (o !== undefined) return o;
  const slash = k.lastIndexOf('/');
  const dot = k.lastIndexOf('.');
  if (dot <= slash) return undefined;
  return ct.defaults.get(k.slice(dot + 1));
}

function setAttr(el: XmlElement, name: string, value: string): void {
  const a = el.attrs.find(([k]) => k === name);
  if (a) a[1] = value;
  else el.attrs.push([name, value]);
}

export function setOverride(ct: ContentTypes, partName: string, type: string): void {
  const k = partKey(partName);
  const existing = elements(ct.doc, 'Override').find((el) => {
    const n = attr(el, 'PartName');
    return n !== undefined && partKey(decodePartName(n)) === k;
  });
  if (existing) setAttr(existing, 'ContentType', type);
  else {
    ct.doc.root.children.push({
      type: 'element',
      name: 'Override',
      attrs: [
        ['PartName', encodePartName(canonPart(partName))],
        ['ContentType', type],
      ],
      children: [],
      selfClosing: true,
    });
  }
  ct.overrides.set(k, type);
}

/** Part key of an `Override` element's `PartName` (cached: removing many parts stays linear). */
const overrideKeys = new WeakMap<XmlElement, string | null>();
function overrideKey(el: XmlElement): string | null {
  let k = overrideKeys.get(el);
  if (k === undefined) {
    const n = attr(el, 'PartName');
    k = n === undefined ? null : partKey(decodePartName(n));
    overrideKeys.set(el, k);
  }
  return k;
}

export function removeOverride(ct: ContentTypes, partName: string): void {
  const k = partKey(partName);
  ct.doc.root.children = ct.doc.root.children.filter(
    (c) => c.type !== 'element' || c.name !== 'Override' || overrideKey(c) !== k,
  );
  ct.overrides.delete(k);
}

/** Remove the Default for `ext` (case-insensitive). */
export function removeDefault(ct: ContentTypes, ext: string): void {
  const k = ext.toLowerCase();
  ct.doc.root.children = ct.doc.root.children.filter(
    (c) =>
      !(c.type === 'element' && c.name === 'Default' && attr(c, 'Extension')?.toLowerCase() === k),
  );
  ct.defaults.delete(k);
}

/** Add a Default for `ext` unless one already exists. */
export function ensureDefault(ct: ContentTypes, ext: string, type: string): void {
  const k = ext.toLowerCase();
  if (ct.defaults.has(k)) return;
  ct.doc.root.children.push({
    type: 'element',
    name: 'Default',
    attrs: [
      ['Extension', ext],
      ['ContentType', type],
    ],
    children: [],
    selfClosing: true,
  });
  ct.defaults.set(k, type);
}

export function serializeContentTypes(ct: ContentTypes): Uint8Array {
  return serializeXmlBytes(ct.doc);
}
