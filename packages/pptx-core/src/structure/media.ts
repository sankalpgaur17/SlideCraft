import type { PptxPackage } from '../package.js';
import { nsView } from '../model/ns.js';
import type { XmlElement } from '../xml/tree.js';
import { relAttrs, STRUCT_REL, targetPart } from './common.js';

/**
 * Image parts a part's XML references (`r:embed`, `r:link` … on pictures, fills, bullets),
 * in document order, each once; references to non-image relationships are skipped.
 */
export function imageRefs(pkg: PptxPackage, part: string): string[] {
  const doc = pkg.getXml(part);
  const v = nsView(doc);
  const rels = pkg.relationships(part);
  const out: string[] = [];
  const walk = (el: XmlElement): void => {
    for (const id of relAttrs(v, el)) {
      const rel = rels.find((r) => r.id === id);
      if (!rel || rel.type !== STRUCT_REL.image) continue;
      const t = targetPart(pkg, part, rel);
      if (t !== null && !out.includes(t)) out.push(t);
    }
    for (const c of el.children) if (c.type === 'element') walk(c);
  };
  walk(doc.root);
  return out;
}
