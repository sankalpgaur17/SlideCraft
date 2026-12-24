import { openPackage } from '@slidecraft/pptx-core';
import type { PptxPackage } from '@slidecraft/pptx-core';
import { attr, canon, kid, kids, local } from './canon.js';
import type { XmlElement } from './canon.js';
import { KEY_SEP, LOOSE } from './model.js';
import type { Flat } from './model.js';
import { flattenPart, isStructuralRel } from './parts.js';
import type { Location } from './parts.js';

/** One difference between the original and the output, named by the kind of thing that changed. */
export interface DeckChange {
  /** `<where>.<what>`, e.g. `slide.run.font`, `theme.fonts`, `part.added.media`. */
  facet: string;
  /** Part name the change is in (the output's name for added parts). */
  part: string;
  /** The shape, paragraph or table cell inside the part, when there is one. */
  target?: string;
  /** 1-based slide the change belongs to (original order; output order for added slides). */
  slide?: number;
  detail?: string;
  /** `ph:<type>` for a placeholder, else the shape kind (`sp`, `pic`, `graphicFrame` …). */
  shapeKind?: string;
}

export interface DeckDiff {
  /** At most `MAX_LISTED` changes; `byFacet` counts all of them. */
  changes: DeckChange[];
  byFacet: Record<string, number>;
  partsCompared: number;
  /** Parts skipped because their bytes (and relationships) are identical. */
  partsIdentical: number;
}

const MAX_LISTED = 20_000;

type PartKind =
  | 'slide'
  | 'layout'
  | 'master'
  | 'notes'
  | 'notesMaster'
  | 'handoutMaster'
  | 'theme'
  | 'presentation'
  | 'media'
  | 'font'
  | 'chart'
  | 'embedding'
  | 'diagram'
  | 'docprops'
  | 'comments'
  | 'customxml'
  | 'settings'
  | 'other';

const KIND_RULES: Array<[RegExp, PartKind]> = [
  [/^\/ppt\/slides\//, 'slide'],
  [/^\/ppt\/slideLayouts\//i, 'layout'],
  [/^\/ppt\/slideMasters\//i, 'master'],
  [/^\/ppt\/notesSlides\//i, 'notes'],
  [/^\/ppt\/notesMasters\//i, 'notesMaster'],
  [/^\/ppt\/handoutMasters\//i, 'handoutMaster'],
  [/^\/ppt\/theme\//i, 'theme'],
  [/^\/ppt\/presentation\.xml$/i, 'presentation'],
  [/^\/ppt\/media\//i, 'media'],
  [/^\/ppt\/fonts\//i, 'font'],
  [/^\/ppt\/(charts|drawings)\//i, 'chart'],
  [/^\/ppt\/embeddings\//i, 'embedding'],
  [/^\/ppt\/diagrams\//i, 'diagram'],
  [/^\/docProps\//i, 'docprops'],
  [/^\/ppt\/(comments|commentAuthors)/i, 'comments'],
  [/^\/customXml\//i, 'customxml'],
  [/^\/ppt\/(presProps|viewProps|tableStyles)\.xml$/i, 'settings'],
];

const kindOf = (part: string): PartKind => {
  for (const [re, k] of KIND_RULES) if (re.test(part)) return k;
  return 'other';
};

const BINARY_KINDS = new Set<PartKind>(['media', 'font', 'embedding']);

interface Entry {
  crc32: number;
  uncompressedSize: number;
}

/** Fast identity of a part's bytes: the ZIP central directory's checksum and size. */
function fingerprint(pkg: PptxPackage, part: string): string {
  const idx = (pkg as unknown as { index?: Map<string, { entry?: Entry }> }).index;
  const e = idx?.get(part.toLowerCase())?.entry;
  if (e) return `${e.crc32}:${e.uncompressedSize}`;
  const bytes = pkg.getBytes(part);
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i]!, 0x01000193);
  return `h${h >>> 0}:${bytes.length}`;
}

const relsPartName = (part: string): string => {
  const i = part.lastIndexOf('/');
  return `${part.slice(0, i)}/_rels/${part.slice(i + 1)}.rels`;
};

function sameRels(a: PptxPackage, b: PptxPackage, part: string): boolean {
  const n = relsPartName(part);
  const ha = a.hasPart(n);
  const hb = b.hasPart(n);
  if (ha !== hb) return false;
  return !ha || fingerprint(a, n) === fingerprint(b, n);
}

function resolver(pkg: PptxPackage, part: string): (id: string) => string {
  const map = new Map<string, string>();
  for (const r of pkg.relationships(part)) {
    const target = pkg.resolve(part, r);
    map.set(r.id, target ? `part:${target}` : `ext:${r.target}`);
  }
  return (id) => map.get(id) ?? `missing:${id}`;
}

function slideNumbers(pkg: PptxPackage): Map<string, number> {
  const out = new Map<string, number>();
  const main = pkg.mainPart;
  let list: XmlElement | undefined;
  try {
    list = kid(pkg.getXml(main).root, 'sldIdLst');
  } catch {
    return out;
  }
  const rel = resolver(pkg, main);
  let i = 1;
  for (const s of list ? kids(list) : []) {
    const id = s.attrs.find(([k]) => k === 'r:id')?.[1];
    const t = id ? rel(id) : '';
    if (t.startsWith('part:')) out.set(t.slice(5).toLowerCase(), i);
    i++;
  }
  return out;
}

function notesSlide(pkg: PptxPackage, part: string): string | undefined {
  for (const r of pkg.relationships(part))
    if (/\/slide$/.test(r.type)) return pkg.resolve(part, r)?.toLowerCase() ?? undefined;
  return undefined;
}

const prefixes = (g: string): string[] => {
  const out = [g];
  let i = g.lastIndexOf('/');
  while (i > 0) {
    g = g.slice(0, i);
    out.push(g);
    i = g.lastIndexOf('/');
  }
  return out;
};

function diffFlat(
  a: Flat,
  b: Flat,
  loc: Location,
  emit: (facet: string, target?: string, detail?: string) => void,
): void {
  const gone = new Set<string>();
  const groups = [...new Set([...a.anchors.keys(), ...b.anchors.keys()])].sort(
    (x, y) => x.length - y.length,
  );
  for (const g of groups) {
    const inA = a.anchors.has(g);
    const inB = b.anchors.has(g);
    if (inA === inB) continue;
    // inside a shape or paragraph that came or went as a whole: reported once, at the top
    if (
      prefixes(g)
        .slice(1)
        .some((x) => gone.has(x))
    )
      continue;
    gone.add(g);
    const f = (a.anchors.get(g) ?? b.anchors.get(g))!;
    if (f === 'shape.added') emit(inB ? 'shape.added' : 'shape.removed', g);
    else emit(f, g, inB ? 'added' : 'removed');
  }
  const keys = new Set([...a.ents.keys(), ...b.ents.keys()]);
  for (const key of keys) {
    const sep = key.indexOf(KEY_SEP);
    const group = key.slice(0, sep);
    if (gone.size && prefixes(group).some((p) => gone.has(p))) continue;
    const ea = a.ents.get(key);
    const eb = b.ents.get(key);
    const ent = (ea ?? eb)!;
    let differs: boolean;
    const ta = ent.looseOf ? (a.ents.get(ent.looseOf)?.v ?? '') : '';
    const tb = ent.looseOf ? (b.ents.get(ent.looseOf)?.v ?? '') : '';
    if (ent.looseOf && ta !== tb) {
      // The words changed: dropping a style that was there is a side effect of rewriting the
      // text (mixed runs merge), but a style the original did not have is a change.
      const before = new Set((ea?.loose ?? '').split(LOOSE).filter(Boolean));
      const after = (eb?.loose ?? '').split(LOOSE).filter(Boolean);
      differs = after.some((x) => !before.has(x));
    } else differs = (ea?.v ?? '') !== (eb?.v ?? '');
    if (differs) emit(ent.facet, group);
  }
  for (const c of new Set([...a.order.keys(), ...b.order.keys()])) {
    const la = a.order.get(c) ?? [];
    const lb = b.order.get(c) ?? [];
    const inA = new Set(la);
    const inB = new Set(lb);
    const sa = la.filter((x) => inB.has(x)).join(',');
    const sb = lb.filter((x) => inA.has(x)).join(',');
    if (sa !== sb) emit('shape.order', c);
  }
  void loc;
}

/** Parts no relationship chain from the package root reaches (dead weight in the file). */
function unreachable(pkg: PptxPackage): Set<string> {
  const seen = new Set<string>();
  const todo: string[] = ['/'];
  while (todo.length) {
    const from = todo.pop()!;
    for (const r of pkg.relationships(from)) {
      const t = pkg.resolve(from, r);
      if (!t || seen.has(t.toLowerCase())) continue;
      seen.add(t.toLowerCase());
      if (pkg.hasPart(t)) todo.push(t);
    }
  }
  return new Set(
    pkg
      .listParts()
      .filter((p) => !seen.has(p.toLowerCase()))
      .map((p) => p.toLowerCase()),
  );
}

function structuralRels(pkg: PptxPackage, part: string): string[] {
  const out: string[] = [];
  for (const r of pkg.relationships(part)) {
    if (!isStructuralRel(r.type)) continue;
    const t = pkg.resolve(part, r);
    out.push(`${r.type.slice(r.type.lastIndexOf('/') + 1)}>${t ?? r.target}`);
  }
  return out;
}

/**
 * Lists every difference between two decks as facets (`slide.run.font`, `theme.fonts`,
 * `part.added.media` …). Parts with identical bytes are skipped without parsing; parts that were
 * only re-serialised (attribute order, whitespace, relationship ids) report nothing.
 */
export function diffDecks(original: Uint8Array, output: Uint8Array): DeckDiff {
  const a = openPackage(original);
  const b = openPackage(output);
  const byFacet: Record<string, number> = {};
  const changes: DeckChange[] = [];
  let compared = 0;
  let identical = 0;
  const slidesA = slideNumbers(a);
  const slidesB = slideNumbers(b);

  const slideOf = (part: string, pkgs: PptxPackage[]): number | undefined => {
    const k = part.toLowerCase();
    const direct = slidesA.get(k) ?? slidesB.get(k);
    if (direct !== undefined) return direct;
    for (const p of pkgs) {
      if (kindOf(part) !== 'notes' || !p.hasPart(part)) continue;
      const s = notesSlide(p, part);
      if (s) return slidesA.get(s) ?? slidesB.get(s);
    }
    return undefined;
  };

  const add = (
    facet: string,
    part: string,
    pkgs: PptxPackage[],
    target?: string,
    detail?: string,
    shapeKind?: string,
  ) => {
    byFacet[facet] = (byFacet[facet] ?? 0) + 1;
    if (changes.length >= MAX_LISTED) return;
    const slide = slideOf(part, pkgs);
    changes.push({
      facet,
      part,
      ...(target ? { target } : {}),
      ...(slide !== undefined ? { slide } : {}),
      ...(detail ? { detail } : {}),
      ...(shapeKind ? { shapeKind } : {}),
    });
  };

  let orphans: Set<string> | undefined;
  const isOrphan = (part: string): boolean => (orphans ??= unreachable(a)).has(part.toLowerCase());

  const names = new Map<string, { a?: string; b?: string }>();
  for (const n of a.listParts()) if (!n.endsWith('.rels')) names.set(n.toLowerCase(), { a: n });
  for (const n of b.listParts())
    if (!n.endsWith('.rels')) names.set(n.toLowerCase(), { ...names.get(n.toLowerCase()), b: n });

  for (const { a: na, b: nb } of names.values()) {
    if (na && !nb)
      add(isOrphan(na) ? 'part.removed.orphan' : `part.removed.${kindOf(na)}`, na, [a]);
    else if (nb && !na) add(`part.added.${kindOf(nb)}`, nb, [b]);
    else if (na && nb) {
      compared++;
      const kind = kindOf(na);
      if (fingerprint(a, na) === fingerprint(b, nb) && sameRels(a, b, na)) {
        identical++;
        continue;
      }
      if (BINARY_KINDS.has(kind) || !/\.(xml|rels|vml|svg)$/i.test(na)) {
        if (fingerprint(a, na) !== fingerprint(b, nb)) add(`part.changed.${kind}`, nb, [a, b]);
        continue;
      }
      const ra = a.getXml(na).root;
      const rb = b.getXml(nb).root;
      const fa = flattenPart(ra, resolver(a, na), structuralRels(a, na));
      const fb = flattenPart(rb, resolver(b, nb), structuralRels(b, nb));
      if (fa && fb) {
        diffFlat(fa.flat, fb.flat, fa.loc, (facet, target, detail) => {
          const sk = target ? target.split('/')[0]! : '';
          const kind = fb.flat.meta.get(sk) ?? fa.flat.meta.get(sk);
          add(`${fa.loc}.${facet}`, nb, [a, b], target, detail, kind);
        });
      } else if (canon(ra, resolver(a, na)) !== canon(rb, resolver(b, nb))) {
        add(`part.changed.${kind}`, nb, [a, b]);
      }
    }
  }
  return { changes, byFacet, partsCompared: compared, partsIdentical: identical };
}

export { attr, local };
