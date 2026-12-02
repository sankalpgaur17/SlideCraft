import { removeUnusedDefaults, setContentType } from '../internal.js';
import { NS, nsView } from '../model/ns.js';
import type { PptxPackage } from '../package.js';
import {
  detachRels,
  isSlideLike,
  partsOfType,
  pruneUnreachable,
  referencedIds,
  removeElements,
  removeRels,
  slideRefs,
  STRUCT_REL,
} from './common.js';
import { repairTiming } from './timing.js';

const PPTX_MAIN =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml';
const PPTM_MAIN = 'application/vnd.ms-powerpoint.presentation.macroEnabled.main+xml';
const VBA_TYPE = 'application/vnd.ms-office.vbaProject';
const LINK_LOCALS = new Set(['hlinkClick', 'hlinkHover', 'hlinkMouseOver']);
const MACRO_ACTION = /^ppaction:\/\/macro/i;

export interface RemoveMacrosResult {
  /** A VBA project was removed. */
  vbaProject: boolean;
  /** ActiveX controls removed. */
  activeX: number;
  /** The main part was macro-enabled and is now a plain presentation (save as `.pptx`). */
  convertedToPptx: boolean;
  /** Links and click/hover actions that ran a macro (`ppaction://macro…`), removed. */
  macroLinks: number;
  /** Slides (1-based) whose animations targeted a removed control and were removed. */
  timingRemoved: number[];
  prunedParts: string[];
}

/**
 * Removes the VBA project (and toolbar customisations), ActiveX controls with their pictures
 * and VML, and turns a macro-enabled presentation into a plain one.
 */
export function removeMacros(pkg: PptxPackage): RemoveMacrosResult {
  const main = pkg.mainPart;
  const vbaIds = new Set(
    pkg
      .relationships(main)
      .filter((r) => r.type === STRUCT_REL.vbaProject || r.type === STRUCT_REL.attachedToolbars)
      .map((r) => r.id),
  );
  const vbaProject = pkg.relationships(main).some((r) => r.type === STRUCT_REL.vbaProject);
  if (vbaIds.size > 0) detachRels(pkg, main, vbaIds);

  // links that run macros would point at nothing once the VBA project is gone
  let macroLinks = 0;
  for (const part of partsOfType(pkg, isSlideLike)) {
    const r = removeElements(
      pkg,
      part,
      (v, el) =>
        v.uri(el) === NS.A &&
        LINK_LOCALS.has(v.local(el)) &&
        MACRO_ACTION.test(v.attr(el, 'action') ?? ''),
    );
    macroLinks += r.removed;
    removeRels(pkg, part, r.orphanIds);
  }

  let activeX = 0;
  const changedSlides = new Set<string>();
  for (const part of partsOfType(pkg, isSlideLike)) {
    const ids = new Set(
      pkg
        .relationships(part)
        .filter((r) => r.type === STRUCT_REL.control)
        .map((r) => r.id),
    );
    if (ids.size === 0) continue;
    activeX += ids.size;
    detachRels(pkg, part, ids);
    changedSlides.add(part);
    // VML drawings hold the controls' legacy shapes; drop them unless something else still uses VML
    const doc = pkg.getXml(part);
    const refs = referencedIds(doc);
    const v = nsView(doc);
    let legacyObjects = false;
    const walk = (el: typeof doc.root): void => {
      for (const c of el.children)
        if (c.type === 'element') {
          if (v.is(c, NS.P, 'oleObj')) legacyObjects = true;
          walk(c);
        }
    };
    walk(doc.root);
    if (!legacyObjects)
      removeRels(
        pkg,
        part,
        pkg
          .relationships(part)
          .filter((r) => r.type === STRUCT_REL.vmlDrawing && !refs.has(r.id))
          .map((r) => r.id),
      );
  }

  const timingRemoved: number[] = [];
  for (const s of slideRefs(pkg))
    if (changedSlides.has(s.part) && repairTiming(pkg, s.part)) timingRemoved.push(s.index);

  let convertedToPptx = false;
  if (pkg.contentType(main) === PPTM_MAIN) {
    setContentType(pkg, main, PPTX_MAIN);
    convertedToPptx = true;
  }
  const changed = vbaIds.size > 0 || activeX > 0 || macroLinks > 0;
  const prunedParts = changed ? pruneUnreachable(pkg) : [];
  if (changed) removeUnusedDefaults(pkg, VBA_TYPE);
  return { vbaProject, activeX, convertedToPptx, macroLinks, timingRemoved, prunedParts };
}
