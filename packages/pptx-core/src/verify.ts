import { openPackage, type OpenOptions } from './open.js';
import type { XmlElement } from './xml/tree.js';

const SLIDE_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide';

export interface IntegrityProblem {
  code: 'DANGLING_RELATIONSHIP' | 'MISSING_CONTENT_TYPE' | 'SLIDE_LIST_MISMATCH' | 'COUNT_CHANGED';
  part?: string;
  detail: string;
}

export interface IntegrityReport {
  ok: boolean;
  partCount: number;
  relationshipCount: number;
  slideCount: number;
  problems: IntegrityProblem[];
}

const localName = (qname: string): string => qname.slice(qname.indexOf(':') + 1);

function countSldIds(root: XmlElement): number {
  const lst = root.children.find(
    (c): c is XmlElement => c.type === 'element' && localName(c.name) === 'sldIdLst',
  );
  if (!lst) return 0;
  return lst.children.filter((c) => c.type === 'element' && localName(c.name) === 'sldId').length;
}

/**
 * Re-opens `bytes` and checks structural integrity. Open errors propagate as `PptxError`.
 * With `baseline`, differing part, relationship or slide counts are reported as `COUNT_CHANGED`.
 */
export function verifyPackage(
  bytes: Uint8Array,
  baseline?: IntegrityReport,
  options?: OpenOptions,
): IntegrityReport {
  const pkg = openPackage(bytes, options);
  const problems: IntegrityProblem[] = [];
  const parts = pkg.listParts();

  for (const part of parts) {
    if (pkg.contentType(part) === undefined) {
      problems.push({
        code: 'MISSING_CONTENT_TYPE',
        part,
        detail: `Part has no content type: ${part}`,
      });
    }
  }

  let relationshipCount = 0;
  for (const source of ['/', ...parts.filter((p) => !p.toLowerCase().endsWith('.rels'))]) {
    for (const rel of pkg.relationships(source)) {
      relationshipCount++;
      const target = pkg.resolve(source, rel);
      if (target !== null && !pkg.hasPart(target)) {
        problems.push({
          code: 'DANGLING_RELATIONSHIP',
          part: source,
          detail: `Relationship ${rel.id} targets missing part ${target}`,
        });
      }
    }
  }

  const slideCount = countSldIds(pkg.getXml(pkg.mainPart).root);
  const slideRels = pkg.relationships(pkg.mainPart).filter((r) => r.type === SLIDE_REL).length;
  if (slideCount !== slideRels) {
    problems.push({
      code: 'SLIDE_LIST_MISMATCH',
      part: pkg.mainPart,
      detail: `sldIdLst has ${slideCount} slides but ${slideRels} slide relationships exist`,
    });
  }

  const report: IntegrityReport = {
    ok: false,
    partCount: parts.length,
    relationshipCount,
    slideCount,
    problems,
  };
  if (baseline) {
    for (const k of ['partCount', 'relationshipCount', 'slideCount'] as const) {
      if (baseline[k] !== report[k]) {
        problems.push({
          code: 'COUNT_CHANGED',
          detail: `${k} changed from ${baseline[k]} to ${report[k]}`,
        });
      }
    }
  }
  report.ok = problems.length === 0;
  return report;
}
