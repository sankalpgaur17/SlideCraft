import {
  assertEditOk,
  keepSlides,
  openPackage,
  prepareOriginal,
  pruneUnusedLayouts,
  verifyStructure,
  writePackage,
  zipFiles,
} from '@slidecraft/pptx-core';
import { baseName, extOf, invalid, isRels, pad, slugify } from './common.js';
import { isSlideLike } from './rels.js';

export type SplitMode =
  | { by: 'every'; size?: number }
  | { by: 'ranges'; ranges: string }
  | { by: 'sections' }
  | { by: 'each' };

export interface SplitOptions {
  fileName?: string;
  /** Default: every 10 slides. */
  mode?: SplitMode;
  /** Called after each output file is made and verified. */
  onProgress?: (done: number, total: number) => void;
}

export interface SplitPart {
  name: string;
  /** Original 1-based slide indexes in this part. */
  slides: number[];
  /** Section name (sections mode). */
  section?: string;
}

export interface SplitResult {
  files: { name: string; bytes: Uint8Array }[];
  /** All files in one archive, when there is more than one. */
  zip?: Uint8Array;
  zipName?: string;
  report: { slideCount: number; parts: SplitPart[] };
}

/** Parses `1-5, 6-12, 14` into inclusive ranges within 1…count. */
export function parseRanges(text: string, count: number): number[][] {
  if (typeof text !== 'string' || text.trim() === '')
    throw invalid('Enter slide ranges such as 1-5, 6-12');
  return text.split(',').map((raw) => {
    const m = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(raw);
    if (!m) throw invalid(`"${raw.trim()}" is not a slide range`, { range: raw });
    const from = Number(m[1]);
    const to = m[2] === undefined ? from : Number(m[2]);
    if (from < 1 || to > count || from > to)
      throw invalid(`Range ${raw.trim()} is outside slides 1-${count}`, { range: raw });
    return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  });
}

interface Group {
  slides: number[];
  section?: string;
}

function groupsFor(
  mode: SplitMode,
  count: number,
  sections: readonly { name: string; slideIndexes: number[] }[],
): Group[] {
  const all = Array.from({ length: count }, (_, i) => i + 1);
  switch (mode.by) {
    case 'every': {
      const size = mode.size ?? 10;
      if (!Number.isInteger(size) || size < 1)
        throw invalid('Slides per file must be a whole number of at least 1', { size });
      const out: Group[] = [];
      for (let i = 0; i < count; i += size) out.push({ slides: all.slice(i, i + size) });
      return out;
    }
    case 'each':
      return all.map((i) => ({ slides: [i] }));
    case 'ranges':
      return parseRanges(mode.ranges, count).map((slides) => ({ slides }));
    case 'sections': {
      const used = sections.filter((s) => s.slideIndexes.length > 0);
      if (used.length === 0) throw invalid('This deck has no sections');
      const out: Group[] = used.map((s) => ({
        slides: [...s.slideIndexes].sort((a, b) => a - b),
        section: s.name,
      }));
      const covered = new Set(out.flatMap((g) => g.slides));
      const rest = all.filter((i) => !covered.has(i));
      if (rest.length > 0) out.push({ slides: rest, section: 'Other slides' });
      return out;
    }
    default:
      throw invalid('Unknown split mode', { mode });
  }
}

/** Splits a deck into several decks (Split tool); every output is verified against the original. */
export function splitDeck(bytes: Uint8Array, options: SplitOptions = {}): SplitResult {
  // the original is opened and checked once and compared with every output
  const original = prepareOriginal(bytes);
  const opkg = original.pkg;
  const deck = original.deck;
  const count = deck.slides.length;
  if (count === 0) throw invalid('This deck has no slides');
  const groups = groupsFor(options.mode ?? { by: 'every', size: 10 }, count, deck.sections);
  const base = baseName(options.fileName);
  const ext = extOf(opkg.kind);
  const taken = new Set<string>();
  const nameFor = (g: Group, i: number): string => {
    let stem =
      g.section !== undefined
        ? slugify(g.section) || `section-${pad(i + 1)}`
        : `part-${pad(i + 1)}`;
    if (taken.has(stem)) {
      let n = 2;
      while (taken.has(`${stem}-${n}`)) n++;
      stem = `${stem}-${n}`;
    }
    taken.add(stem);
    return `${base}-${stem}.${ext}`;
  };

  const files: SplitResult['files'] = [];
  const parts: SplitPart[] = [];
  options.onProgress?.(0, groups.length);
  groups.forEach((g, i) => {
    const pkg = openPackage(bytes);
    const kept = keepSlides(pkg, g.slides);
    pruneUnusedLayouts(pkg);
    const out = writePackage(pkg);
    assertEditOk(
      verifyStructure(original, out, {
        keptSlides: g.slides,
        mayChange: (p) => isRels(p) || p === opkg.mainPart || isSlideLike(opkg.contentType(p)),
        hyperlinksRemoved: kept.linksRemoved > 0,
      }),
    );
    const name = nameFor(g, i);
    files.push({ name, bytes: out });
    parts.push(
      g.section !== undefined
        ? { name, slides: g.slides, section: g.section }
        : { name, slides: g.slides },
    );
    options.onProgress?.(i + 1, groups.length);
  });
  const result: SplitResult = { files, report: { slideCount: count, parts } };
  if (files.length > 1) {
    result.zip = zipFiles(files, { store: true }); // decks are already compressed
    result.zipName = `${base}-split.zip`;
  }
  return result;
}
