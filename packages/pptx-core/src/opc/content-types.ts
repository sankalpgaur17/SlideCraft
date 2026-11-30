import { ErrorCode, PptxError } from '../errors.js';
import { parseXmlBytes } from '../xml/parse.js';
import { serializeXmlBytes } from '../xml/serialize.js';
import type { XmlDocument, XmlElement } from '../xml/tree.js';
import { normalizePartName } from './names.js';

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

const key = (partName: string): string => normalizePartName(partName).toLowerCase();

export function parseContentTypes(bytes: Uint8Array): ContentTypes {
  const doc = parseXmlBytes(bytes);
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
    if (name !== undefined && type !== undefined && !overrides.has(key(name))) {
      overrides.set(key(name), type);
    }
  }
  return { defaults, overrides, doc };
}

export function contentTypeOf(ct: ContentTypes, partName: string): string | undefined {
  const k = key(partName);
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

/** Percent-encode each path segment for use in a PartName attribute. */
function encodePartName(name: string): string {
  return name.split('/').map(encodeURIComponent).join('/');
}

export function setOverride(ct: ContentTypes, partName: string, type: string): void {
  const k = key(partName);
  const existing = elements(ct.doc, 'Override').find((el) => {
    const n = attr(el, 'PartName');
    return n !== undefined && key(n) === k;
  });
  if (existing) setAttr(existing, 'ContentType', type);
  else {
    ct.doc.root.children.push({
      type: 'element',
      name: 'Override',
      attrs: [
        ['PartName', encodePartName(normalizePartName(partName))],
        ['ContentType', type],
      ],
      children: [],
      selfClosing: true,
    });
  }
  ct.overrides.set(k, type);
}

export function removeOverride(ct: ContentTypes, partName: string): void {
  const k = key(partName);
  ct.doc.root.children = ct.doc.root.children.filter((c) => {
    if (c.type !== 'element' || c.name !== 'Override') return true;
    const n = attr(c, 'PartName');
    return n === undefined || key(n) !== k;
  });
  ct.overrides.delete(k);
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
