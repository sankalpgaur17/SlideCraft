import { NS, nsView } from '../model/ns.js';
import type { PptxPackage } from '../package.js';
import { detachRels, pruneUnreachable, STRUCT_REL, targetPart } from './common.js';

const P188 = 'http://schemas.microsoft.com/office/powerpoint/2018/8/main';
const COMMENT_RELS = new Set<string>([STRUCT_REL.comments, STRUCT_REL.modernComments]);
const AUTHOR_RELS = new Set<string>([STRUCT_REL.commentAuthors, STRUCT_REL.authors]);

export interface RemoveCommentsResult {
  /** Comments removed (legacy `p:cm` and modern `p188:cm`, replies included). */
  comments: number;
  prunedParts: string[];
}

function countComments(pkg: PptxPackage, part: string): number {
  try {
    const doc = pkg.getXml(part);
    const v = nsView(doc);
    let n = 0;
    const walk = (el: typeof doc.root): void => {
      for (const c of el.children)
        if (c.type === 'element') {
          if (v.is(c, NS.P, 'cm') || v.is(c, P188, 'cm') || v.is(c, P188, 'reply')) n++;
          walk(c);
        }
    };
    walk(doc.root);
    return n;
  } catch {
    return 0; // unreadable comment parts are removed all the same
  }
}

/** Removes legacy and modern (threaded) comments, their author lists and the slide references. */
export function removeComments(pkg: PptxPackage): RemoveCommentsResult {
  let comments = 0;
  let changed = false;
  for (const source of pkg.listParts()) {
    if (source.toLowerCase().endsWith('.rels')) continue;
    const rels = pkg
      .relationships(source)
      .filter((r) => COMMENT_RELS.has(r.type) || AUTHOR_RELS.has(r.type));
    if (rels.length === 0) continue;
    for (const r of rels)
      if (COMMENT_RELS.has(r.type)) {
        const t = targetPart(pkg, source, r);
        if (t) comments += countComments(pkg, t);
      }
    detachRels(pkg, source, new Set(rels.map((r) => r.id)));
    changed = true;
  }
  return { comments, prunedParts: changed ? pruneUnreachable(pkg) : [] };
}
