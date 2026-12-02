import { setPartXml } from '../internal.js';
import { forgetNsView, NS, nsView } from '../model/ns.js';
import type { PptxPackage } from '../package.js';
import type { XmlElement } from '../xml/tree.js';
import {
  checkIndexes,
  detachRels,
  pruneUnreachable,
  slideRefs,
  STRUCT_REL,
  targetPart,
} from './common.js';

export interface RemoveSlidesResult {
  /** 1-based indexes (in the original order) of the slides removed. */
  removed: number[];
  /** Links on remaining slides, layouts or notes that jumped to a removed slide (dropped). */
  linksRemoved: number;
  /** Sections left without slides (dropped). */
  sectionsRemoved: string[];
  /** Parts no longer used (removed). */
  prunedParts: string[];
}

/** Drops the removed slide ids from `p14:sectionLst`; empty sections go too. */
function updateSections(pkg: PptxPackage, sldIds: ReadonlySet<number>): string[] {
  const doc = pkg.getXml(pkg.mainPart);
  const v = nsView(doc);
  const removedSections: string[] = [];
  let changed = false;
  const lists: XmlElement[] = [];
  const find = (el: XmlElement): void => {
    for (const c of el.children)
      if (c.type === 'element') {
        if (v.is(c, NS.P14, 'sectionLst')) lists.push(c);
        else find(c);
      }
  };
  find(doc.root);
  for (const lst of lists) {
    for (const sec of v.children(lst, NS.P14, 'section')) {
      const il = v.child(sec, NS.P14, 'sldIdLst');
      if (il) {
        const before = il.children.length;
        il.children = il.children.filter(
          (c) =>
            !(
              c.type === 'element' &&
              v.is(c, NS.P14, 'sldId') &&
              sldIds.has(Number(v.attr(c, 'id')))
            ),
        );
        changed ||= il.children.length !== before;
      }
      if (!il || !il.children.some((c) => c.type === 'element')) {
        lst.children = lst.children.filter((c) => c !== sec);
        removedSections.push(v.attr(sec, 'name') ?? '');
        changed = true;
      }
    }
    if (!lst.children.some((c) => c.type === 'element')) {
      // drop the whole p:ext (and an extLst left empty)
      const ext = v.parent(lst);
      const extLst = ext && v.parent(ext);
      if (ext && extLst && v.local(ext) === 'ext') {
        extLst.children = extLst.children.filter((c) => c !== ext);
        if (!extLst.children.some((c) => c.type === 'element')) {
          const owner = v.parent(extLst);
          if (owner) owner.children = owner.children.filter((c) => c !== extLst);
        }
      }
    }
  }
  if (changed) {
    forgetNsView(doc);
    setPartXml(pkg, pkg.mainPart, doc);
  }
  return removedSections;
}

/**
 * Removes slides (1-based indexes) with their notes, comments and everything only they used.
 * Slide ids of the remaining slides are unchanged; sections and custom shows are updated, and
 * links to removed slides are dropped.
 */
export function removeSlides(pkg: PptxPackage, indexes: readonly number[]): RemoveSlidesResult {
  const refs = slideRefs(pkg);
  const set = checkIndexes(indexes, refs.length);
  const gone = refs.filter((s) => set.has(s.index));
  if (gone.length === 0)
    return { removed: [], linksRemoved: 0, sectionsRemoved: [], prunedParts: [] };
  const goneParts = new Set(gone.map((s) => s.part));
  // notes of removed slides link back to them; they are removed with the slide
  const goneNotes = new Set<string>();
  for (const s of gone)
    for (const r of pkg.relationships(s.part))
      if (r.type === STRUCT_REL.notesSlide) {
        const t = targetPart(pkg, s.part, r);
        if (t) goneNotes.add(t);
      }

  const main = pkg.mainPart;
  detachRels(pkg, main, new Set(gone.map((s) => s.rId)));
  const sectionsRemoved = updateSections(pkg, new Set(gone.map((s) => s.sldId)));

  let linksRemoved = 0;
  for (const source of pkg.listParts()) {
    if (goneParts.has(source) || goneNotes.has(source) || source === main) continue;
    if (source.toLowerCase().endsWith('.rels')) continue;
    const ids = new Set(
      pkg
        .relationships(source)
        .filter((r) => {
          const t = targetPart(pkg, source, r);
          return t !== null && goneParts.has(t);
        })
        .map((r) => r.id),
    );
    if (ids.size === 0) continue;
    linksRemoved += detachRels(pkg, source, ids).removed;
  }
  return {
    removed: gone.map((s) => s.index),
    linksRemoved,
    sectionsRemoved,
    prunedParts: pruneUnreachable(pkg),
  };
}

/** Keeps only the given slides (1-based indexes), in their current order. */
export function keepSlides(pkg: PptxPackage, indexes: readonly number[]): RemoveSlidesResult {
  const refs = slideRefs(pkg);
  const keep = checkIndexes(indexes, refs.length);
  return removeSlides(
    pkg,
    refs.filter((s) => !keep.has(s.index)).map((s) => s.index),
  );
}

export interface PruneLayoutsResult {
  layouts: string[];
  masters: string[];
  prunedParts: string[];
}

/**
 * Removes layouts no slide uses (each kept master keeps at least one layout) and masters none of
 * whose layouts are used (at least one master stays), then prunes what that left unused.
 */
export function pruneUnusedLayouts(pkg: PptxPackage): PruneLayoutsResult {
  const used = new Set<string>();
  for (const s of slideRefs(pkg))
    for (const r of pkg.relationships(s.part))
      if (r.type === STRUCT_REL.slideLayout) {
        const t = targetPart(pkg, s.part, r);
        if (t) used.add(t);
      }
  const main = pkg.mainPart;
  const masters = pkg
    .relationships(main)
    .filter((r) => r.type === STRUCT_REL.slideMaster)
    .map((r) => ({ rel: r, part: targetPart(pkg, main, r) }))
    .filter((m): m is { rel: typeof m.rel; part: string } => m.part !== null);
  const layoutsOf = (master: string) =>
    pkg
      .relationships(master)
      .filter((r) => r.type === STRUCT_REL.slideLayout)
      .map((r) => ({ id: r.id, part: targetPart(pkg, master, r) }));
  const isUsed = (m: { part: string }): boolean =>
    layoutsOf(m.part).some((l) => l.part !== null && used.has(l.part));
  const keepMasters = masters.filter(isUsed);
  if (keepMasters.length === 0 && masters.length > 0) keepMasters.push(masters[0]!);

  const removedMasters: string[] = [];
  const dropMasters = masters.filter((m) => !keepMasters.includes(m));
  if (dropMasters.length > 0) {
    detachRels(pkg, main, new Set(dropMasters.map((m) => m.rel.id)));
    removedMasters.push(...dropMasters.map((m) => m.part));
  }
  const removedLayouts: string[] = [];
  for (const m of keepMasters) {
    const layouts = layoutsOf(m.part);
    let unused = layouts.filter((l) => l.part === null || !used.has(l.part));
    if (unused.length === layouts.length) unused = unused.slice(1); // keep one layout
    if (unused.length === 0) continue;
    detachRels(pkg, m.part, new Set(unused.map((l) => l.id)));
    for (const l of unused) if (l.part) removedLayouts.push(l.part);
  }
  const prunedParts = pruneUnreachable(pkg);
  return {
    layouts: removedLayouts.filter((l) => !pkg.hasPart(l)),
    masters: removedMasters.filter((m) => !pkg.hasPart(m)),
    prunedParts,
  };
}
