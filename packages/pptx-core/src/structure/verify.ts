import { PptxError } from '../errors.js';
import { loadDeck } from '../model/deck.js';
import type { Deck } from '../model/deck.js';
import { NS, nsView } from '../model/ns.js';
import { readPresentation } from '../model/presentation.js';
import { elementOf } from '../model/shapes.js';
import type { Shape } from '../model/types.js';
import { compareParts, compareSlidePair } from '../ops/verify-edit.js';
import type { EditDifference, EditReport } from '../ops/verify-edit.js';
import { partKey } from '../opc/names.js';
import { openPackage } from '../open.js';
import type { PackageKind, PptxPackage } from '../package.js';
import { verifyPackage } from '../verify.js';
import type { XmlElement } from '../xml/tree.js';
import {
  partsOfType,
  referencedIds,
  relAttrs,
  slideRefs,
  STRUCT_REL,
  targetPart,
} from './common.js';
import { hasDeadZoom, remainingTargets } from './slides.js';
import { danglingTiming } from './timing.js';

/** What a structure transform (remove slides, clean, split …) was allowed to change. */
export interface StructureExpectations {
  /** Original 1-based slide indexes the output keeps, in output order. */
  keptSlides: readonly number[];
  /** Parts (present in both packages) whose bytes may differ. */
  mayChange: (partName: string) => boolean;
  /**
   * Parts a kept slide (or the presentation) still uses that may nevertheless be removed, e.g.
   * notes slides when cleaning notes. Parts nothing kept uses may always be removed.
   */
  mayRemove?: (partName: string, contentType: string | undefined) => boolean;
  /** Parts the output may add (e.g. a re-encoded image saved under a new extension). */
  mayAdd?: (partName: string, contentType: string | undefined) => boolean;
  /** Relationship types whose targets do not count as used (e.g. comments being removed). */
  ignoreRelTypes?: readonly string[];
  /** Notes were removed: kept slides must have no notes. */
  notesRemoved?: boolean;
  /** Links were removed: a run that had a link may lose it (and its link colour). */
  hyperlinksRemoved?: boolean;
  /** Original image parts whose bytes may differ (re-encoded); pictures must still show an image. */
  imageMayChange?: (partName: string) => boolean;
  /** Expected kind of the output (default: the original's). */
  kind?: PackageKind;
}

export interface StructureReport extends EditReport {
  /** Parts of the original missing from the output. */
  removedParts: string[];
}

/**
 * Parts the given slides (1-based) and the presentation itself use: everything reachable from
 * the package root except other slides, unused layouts (master → layout) and the targets of
 * `ignoreRelTypes`.
 */
export function slideDependencies(
  pkg: PptxPackage,
  slideIndexes: readonly number[],
  ignoreRelTypes: readonly string[] = [],
): Set<string> {
  const ignore = new Set(ignoreRelTypes);
  const refs = slideRefs(pkg);
  const wanted = new Set(slideIndexes);
  const seen = new Set<string>();
  const queue: string[] = [];
  const visit = (p: string | null): void => {
    if (p === null || seen.has(p)) return;
    seen.add(p);
    queue.push(p);
  };
  const masterType = STRUCT_REL.slideMaster;
  for (const r of pkg.relationships('/')) if (!ignore.has(r.type)) visit(targetPart(pkg, '/', r));
  for (const s of refs) if (wanted.has(s.index)) visit(s.part);
  while (queue.length > 0) {
    const source = queue.shift()!;
    const isMain = source === pkg.mainPart;
    const ct = pkg.contentType(source) ?? '';
    const isMaster = ct.endsWith('slideMaster+xml');
    for (const r of pkg.relationships(source)) {
      if (ignore.has(r.type) || r.type === STRUCT_REL.slide) continue;
      if (isMain && r.type === masterType) continue;
      if (isMaster && r.type === STRUCT_REL.slideLayout) continue;
      visit(targetPart(pkg, source, r));
    }
  }
  return seen;
}

const PROBLEM = (code: string, part: string, detail: string): string => `${code}|${part}|${detail}`;

/** Master and layout ids: each ≥ 2147483648 and unique across masters and layouts together. */
function masterLayoutIdProblems(pkg: PptxPackage): string[] {
  const out: string[] = [];
  const seen = new Set<number>();
  const check = (part: string, raw: string | undefined, what: string): void => {
    const id = Number(raw);
    if (!Number.isInteger(id) || id < 2147483648 || id > 4294967295)
      out.push(PROBLEM('MASTER_ID', part, `${what} id ${raw} is outside 2147483648…4294967295`));
    else if (seen.has(id)) out.push(PROBLEM('MASTER_ID', part, `${what} id ${id} is used twice`));
    seen.add(id);
  };
  const lists = (part: string, list: string, item: string, what: string): void => {
    let doc;
    try {
      doc = pkg.getXml(part);
    } catch {
      return;
    }
    const v = nsView(doc);
    const lst = v.child(doc.root, NS.P, list);
    for (const e of lst ? v.children(lst, NS.P, item) : []) check(part, v.attr(e, 'id'), what);
  };
  lists(pkg.mainPart, 'sldMasterIdLst', 'sldMasterId', 'Master');
  for (const r of pkg.relationships(pkg.mainPart)) {
    if (r.type !== STRUCT_REL.slideMaster) continue;
    const m = targetPart(pkg, pkg.mainPart, r);
    if (m && pkg.hasPart(m)) lists(m, 'sldLayoutIdLst', 'sldLayoutId', 'Layout');
  }
  return out;
}

/** @internal Integrity problems beyond `verifyPackage`: ids, references, animation targets, overrides. */
export function structuralProblems(pkg: PptxPackage): string[] {
  const out: string[] = [];
  for (const p of pkg.listParts().filter((n) => n.toLowerCase().endsWith('.rels'))) {
    const rels = (() => {
      try {
        return pkg.relsFor(p.replace(/_rels\/([^/]*)\.rels$/i, '$1')) ?? null;
      } catch {
        return null;
      }
    })();
    const seen = new Set<string>();
    for (const r of rels?.rels ?? []) {
      if (seen.has(r.id))
        out.push(PROBLEM('DUPLICATE_REL_ID', p, `Relationship id ${r.id} is used twice`));
      seen.add(r.id);
    }
  }
  const info = readPresentation(pkg);
  const ids = new Set<number>();
  for (const e of info.sldIds) {
    if (!Number.isInteger(e.sldId) || e.sldId < 256 || e.sldId > 2147483647)
      out.push(PROBLEM('SLIDE_ID', pkg.mainPart, `Slide id ${e.sldId} is outside 256…2147483647`));
    else if (ids.has(e.sldId))
      out.push(PROBLEM('SLIDE_ID', pkg.mainPart, `Slide id ${e.sldId} is used twice`));
    ids.add(e.sldId);
  }
  for (const sec of info.sectionDefs)
    for (const id of sec.sldIds)
      if (!ids.has(id))
        out.push(
          PROBLEM('SECTION_SLIDE', pkg.mainPart, `Section "${sec.name}" lists missing slide ${id}`),
        );
  out.push(...masterLayoutIdProblems(pkg));
  const xmlParts = partsOfType(
    pkg,
    (ct) => ct.endsWith('+xml') && (ct.includes('presentationml') || ct.includes('drawingml')),
  );
  for (const part of xmlParts) {
    let doc;
    try {
      doc = pkg.getXml(part);
    } catch {
      continue; // unreadable XML is the reader's concern; kept parts are compared byte for byte
    }
    const relIds = new Set(pkg.relationships(part).map((r) => r.id));
    for (const id of referencedIds(doc))
      if (!relIds.has(id))
        out.push(PROBLEM('BROKEN_REFERENCE', part, `References missing relationship ${id}`));
    if (danglingTiming(doc).length > 0)
      out.push(
        PROBLEM('TIMING_TARGET_MISSING', part, 'Animation targets a shape that does not exist'),
      );
  }
  for (const key of pkg.contentTypes.overrides.keys())
    if (!pkg.index.has(key))
      out.push(PROBLEM('STALE_OVERRIDE', key, `Content type override for missing part ${key}`));
  return out;
}

/** Targets of kept slides' relationships referenced only from zooms whose target is gone. */
function deadZoomParts(
  pkg: PptxPackage,
  kept: readonly number[],
  targets: ReturnType<typeof remainingTargets>,
): Set<string> {
  const out = new Set<string>();
  const refs = slideRefs(pkg);
  for (const idx of kept) {
    const part = refs.find((r) => r.index === idx)?.part;
    if (!part) continue;
    const doc = pkg.getXml(part);
    const v = nsView(doc);
    const inside = new Set<string>();
    const outside = new Set<string>();
    const walk = (el: XmlElement, dead: boolean): void => {
      for (const c of v.children(el)) {
        const d =
          dead ||
          ((v.is(c, NS.MC, 'AlternateContent') || v.is(c, NS.P, 'graphicFrame')) &&
            hasDeadZoom(v, c, targets));
        for (const id of relAttrs(v, c)) (d ? inside : outside).add(id);
        walk(c, d);
      }
    };
    walk(doc.root, false);
    for (const r of pkg.relationships(part))
      if (inside.has(r.id) && !outside.has(r.id)) {
        const t = targetPart(pkg, part, r);
        if (t) out.add(t);
      }
  }
  return out;
}

/** Runs whose `a:rPr` carries a click or hover link. */
function linkedRuns(deck: Deck, slideIndex: number): Set<string> {
  const slide = deck.slides[slideIndex - 1]!;
  const v = nsView(deck.pkg.getXml(slide.partName));
  const out = new Set<string>();
  const walk = (shapes: readonly Shape[]): void => {
    for (const s of shapes) {
      const paras = [...s.paragraphs, ...(s.table?.cells.flatMap((c) => c.paragraphs) ?? [])];
      for (const p of paras)
        for (const r of p.runs) {
          const el = elementOf.get(r);
          const rPr = el && v.child(el, NS.A, 'rPr');
          if (rPr && (v.child(rPr, NS.A, 'hlinkClick') || v.child(rPr, NS.A, 'hlinkHover')))
            out.add(r.id);
        }
      walk(s.children);
    }
  };
  walk(slide.shapes);
  return out;
}

/** An original deck opened and checked once, for comparing it with several outputs (Split). */
export interface PreparedOriginal {
  readonly bytes: Uint8Array;
  readonly pkg: PptxPackage;
  readonly deck: Deck;
  /** `verifyPackage` problems of the original (keys). */
  readonly problems: ReadonlySet<string>;
  /** `structuralProblems` of the original. */
  readonly structural: ReadonlySet<string>;
}

/** Opens and checks an original once; pass the result to `verifyStructure` for each output. */
export function prepareOriginal(bytes: Uint8Array): PreparedOriginal {
  const pkg = openPackage(bytes);
  return {
    bytes,
    pkg,
    deck: loadDeck(pkg),
    problems: new Set(
      verifyPackage(bytes).problems.map((p) => PROBLEM(p.code, p.part ?? '', p.detail)),
    ),
    structural: new Set(structuralProblems(pkg)),
  };
}

/**
 * Compares the output of a structure transform with its original (both from bytes): integrity
 * (including problems `verifyPackage` does not check), slide list, every kept slide's shapes,
 * text, resolved properties and notes, and which parts were removed or changed. `ok` is true only
 * when every difference is allowed by `expectations`.
 */
export function verifyStructure(
  original: Uint8Array | PreparedOriginal,
  output: Uint8Array,
  expectations: StructureExpectations,
): StructureReport {
  const diffs: EditDifference[] = [];
  const counts = { slides: 0, shapes: 0, runs: 0 };
  const done = (changedParts: string[] = [], removedParts: string[] = []): StructureReport => ({
    ok: diffs.length === 0,
    differences: diffs,
    changedParts,
    removedParts,
    counts,
  });
  const prep = original instanceof Uint8Array ? prepareOriginal(original) : original;
  const pa = prep.pkg;
  const a = prep.deck;
  counts.slides = a.slides.length;
  let pb: PptxPackage;
  try {
    pb = openPackage(output);
    const known = prep.problems;
    for (const p of verifyPackage(output).problems)
      if (!known.has(PROBLEM(p.code, p.part ?? '', p.detail)))
        diffs.push({ kind: 'integrity', where: p.part ?? '', detail: `${p.code}: ${p.detail}` });
    const before = prep.structural;
    for (const p of structuralProblems(pb))
      if (!before.has(p)) {
        const [code, part, detail] = p.split('|') as [string, string, string];
        diffs.push({ kind: 'integrity', where: part, detail: `${code}: ${detail}` });
      }
  } catch (e) {
    if (!(e instanceof PptxError)) throw e;
    diffs.push({ kind: 'integrity', where: '', detail: `output cannot be opened: ${e.code}` });
    return done();
  }
  const wantKind = expectations.kind ?? pa.kind;
  if (pb.kind !== wantKind)
    diffs.push({
      kind: 'kind',
      where: pb.mainPart,
      detail: `package kind ${pa.kind} → ${pb.kind} (expected ${wantKind})`,
    });

  const needed = slideDependencies(pa, expectations.keptSlides, expectations.ignoreRelTypes);
  // parts only zooms to removed slides or sections used may go with those zooms
  const zoomOnly = deadZoomParts(pa, expectations.keptSlides, remainingTargets(pb));
  const changedParts = compareParts(pa, pb);
  const removedParts: string[] = [];
  for (const part of changedParts) {
    const inA = pa.hasPart(part);
    const inB = pb.hasPart(part);
    if (inA && !inB) {
      removedParts.push(part);
      if (part.toLowerCase().endsWith('.rels')) continue; // rels go with their source part
      const name = pa.index.get(partKey(part))!.partName;
      if (
        needed.has(name) &&
        !zoomOnly.has(name) &&
        !expectations.mayRemove?.(name, pa.contentType(name))
      )
        diffs.push({ kind: 'part', where: part, detail: 'part removed but a kept slide needs it' });
    } else if (!inA) {
      const name = pb.index.get(partKey(part))!.partName;
      if (!expectations.mayAdd?.(name, pb.contentType(name)))
        diffs.push({ kind: 'part', where: part, detail: 'part added' });
    } else if (!expectations.mayChange(part))
      diffs.push({ kind: 'part', where: part, detail: 'part changed but is not allowed to' });
  }

  const b = loadDeck(pb);
  if (b.slides.length !== expectations.keptSlides.length) {
    diffs.push({
      kind: 'slideCount',
      where: '',
      detail: `${b.slides.length} slides, expected ${expectations.keptSlides.length}`,
    });
    return done(changedParts, removedParts);
  }
  const targets = remainingTargets(pb);
  expectations.keptSlides.forEach((ia, i) => {
    const ib = i + 1;
    const sa = a.slides[ia - 1];
    if (!sa) {
      diffs.push({
        kind: 'slideCount',
        where: `slide ${ia}`,
        detail: 'kept slide is not in the original',
      });
      return;
    }
    const sb = b.slides[i]!;
    const links = expectations.hyperlinksRemoved ? linkedRuns(a, ia) : null;
    const zoomMayGo = (s: Shape): boolean => {
      let el = elementOf.get(s);
      const v = nsView(pa.getXml(sa.partName));
      // a zoom's fallback picture goes with its mc:AlternateContent
      for (let p = el && v.parent(el); p; p = v.parent(p))
        if (v.is(p, NS.MC, 'AlternateContent')) el = p;
      return el !== undefined && hasDeadZoom(v, el, targets);
    };
    compareSlidePair(
      diffs,
      a,
      b,
      ia,
      ib,
      {
        shapeMayGo: zoomMayGo,
        ...(links ? { linkMayChange: (id: string) => links.has(id) } : {}),
        ...(expectations.imageMayChange ? { imageMayChange: expectations.imageMayChange } : {}),
      },
      counts,
    );
    if (sa.hidden !== sb.hidden)
      diffs.push({
        kind: 'hidden',
        where: `slide ${ia}`,
        detail: `hidden ${sa.hidden} → ${sb.hidden}`,
      });
    const wantNotes = expectations.notesRemoved ? null : sa.notesText;
    if (sb.notesText !== wantNotes)
      diffs.push({
        kind: 'notes',
        where: `slide ${ia}`,
        detail: `notes ${JSON.stringify(sa.notesText)} → ${JSON.stringify(sb.notesText)}`,
      });
  });
  return done(changedParts, removedParts);
}
