import type { PptxPackage } from '../package.js';
import { detachRels, pruneUnreachable, slideRefs, STRUCT_REL } from './common.js';

export interface RemoveNotesResult {
  /** Slides that had a notes page. */
  slides: number;
  prunedParts: string[];
}

/** Removes every slide's notes page; the notes master (the notes page design) stays. */
export function removeNotes(pkg: PptxPackage): RemoveNotesResult {
  let slides = 0;
  for (const s of slideRefs(pkg)) {
    const ids = new Set(
      pkg
        .relationships(s.part)
        .filter((r) => r.type === STRUCT_REL.notesSlide)
        .map((r) => r.id),
    );
    if (ids.size === 0) continue;
    slides++;
    detachRels(pkg, s.part, ids);
  }
  return { slides, prunedParts: slides > 0 ? pruneUnreachable(pkg) : [] };
}
