import { setPartXml } from '../internal.js';
import { forgetNsView, NS, nsView } from '../model/ns.js';
import type { NsView } from '../model/ns.js';
import type { PptxPackage } from '../package.js';
import type { XmlDocument, XmlElement } from '../xml/tree.js';

function each(el: XmlElement, fn: (e: XmlElement) => void): void {
  for (const c of el.children)
    if (c.type === 'element') {
      fn(c);
      each(c, fn);
    }
}

/** Shape ids (`cNvPr@id`) anywhere in the document, in any namespace. */
function shapeIds(v: NsView, doc: XmlDocument): Set<string> {
  const ids = new Set<string>();
  each(doc.root, (e) => {
    if (v.local(e) === 'cNvPr') {
      const id = v.attr(e, 'id');
      if (id !== undefined) ids.add(id);
    }
  });
  return ids;
}

/** `p:timing` elements of a slide whose targets (`spid`) name shapes the slide no longer has. */
export function danglingTiming(doc: XmlDocument): XmlElement[] {
  const v = nsView(doc);
  const timings: XmlElement[] = [];
  each(doc.root, (e) => {
    if (v.is(e, NS.P, 'timing')) timings.push(e);
  });
  if (timings.length === 0) return [];
  const ids = shapeIds(v, doc);
  return timings.filter((t) => {
    let bad = false;
    each(t, (e) => {
      const spid =
        (v.is(e, NS.P, 'spTgt') || v.is(e, NS.P, 'bldP') || v.local(e) === 'bldGraphic') &&
        v.attr(e, 'spid');
      if (spid && !ids.has(spid)) bad = true;
    });
    return bad;
  });
}

/**
 * Removes a slide's animation timing when it targets shapes that are gone (PowerPoint repairs
 * such files). Returns whether the slide changed.
 */
export function repairTiming(pkg: PptxPackage, slidePart: string): boolean {
  const doc = pkg.getXml(slidePart);
  const bad = danglingTiming(doc);
  if (bad.length === 0) return false;
  const v = nsView(doc);
  for (const t of bad) {
    const parent = v.parent(t)!;
    parent.children = parent.children.filter((c) => c !== t);
  }
  forgetNsView(doc);
  setPartXml(pkg, slidePart, doc);
  return true;
}
