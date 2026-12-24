import type { XmlDocument } from '@slidecraft/pptx-core';

export type XmlElement = XmlDocument['root'];
export type XmlNode = XmlElement['children'][number];

/** Local name of a qualified name (`a:latin` becomes `latin`). */
export const local = (name: string): string => {
  const i = name.indexOf(':');
  return i < 0 ? name : name.slice(i + 1);
};

export const kids = (el: XmlElement): XmlElement[] =>
  el.children.filter((c): c is XmlElement => c.type === 'element');

export const kid = (el: XmlElement | undefined, name: string): XmlElement | undefined =>
  el ? kids(el).find((c) => local(c.name) === name) : undefined;

export const attr = (el: XmlElement | undefined, name: string): string | undefined =>
  el?.attrs.find(([k]) => k === name || local(k) === name)?.[1];

/** Maps a relationship id to a stable description of what it points at. */
export type RelResolver = (id: string) => string;

/**
 * Pictures a canonical string refers to (`r:embed`, `r:pict`), in order. The string itself says
 * only `IMG`, so a picture file that was re-encoded and renamed is a picture change (collected by
 * `Builder.put` under `picture.image`), not a change of whatever draws with it (fill, background,
 * bullet, theme).
 */
export const imageSink: string[] = [];

const REL_ATTRS = new Set(['id', 'embed', 'link', 'pict', 'dm', 'lo', 'qs', 'cs']);
/** Attributes that only record editing history; never a change. */
const NOISE_ATTRS = new Set(['dirty', 'err', 'smtClean']);

const isNs = (k: string): boolean => k === 'xmlns' || k.startsWith('xmlns:');

const text = (n: XmlNode): string | undefined =>
  n.type === 'text' ? n.value : n.type === 'cdata' ? n.value : undefined;

/**
 * Canonical form of an element: local names, sorted attributes, no namespace declarations, no
 * whitespace between elements, relationship ids replaced by their targets. Two serialisations of
 * the same content give the same string.
 */
export function canon(el: XmlElement, rel: RelResolver): string {
  const attrs = el.attrs
    .filter(([k]) => !isNs(k) && !NOISE_ATTRS.has(local(k)))
    .map(([k, v]): [string, string] => {
      const isRel = k.startsWith('r:') && REL_ATTRS.has(local(k));
      if (isRel && (local(k) === 'embed' || local(k) === 'pict')) {
        imageSink.push(rel(v));
        return [local(k), 'IMG'];
      }
      return [local(k), isRel ? rel(v) : v];
    })
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  let out = `<${local(el.name)}`;
  for (const [k, v] of attrs) out += ` ${k}=${JSON.stringify(v)}`;
  out += '>';
  for (const c of el.children) {
    if (c.type === 'element') out += canon(c, rel);
    else {
      const t = text(c);
      if (t !== undefined && t.trim() !== '') out += JSON.stringify(t);
    }
  }
  return out + '</>';
}

export const canonAll = (els: XmlElement[], rel: RelResolver): string =>
  els.map((e) => canon(e, rel)).join('');
