import {
  appendDeck,
  assertEditOk,
  convertToPresentation,
  deduplicateMedia,
  loadDeck,
  openPackage,
  setSections,
  verifyMerge,
  writePackage,
} from '@slidecraft/pptx-core';
import type { AppendNoteCode, MergeReport, PackageKind, PptxPackage } from '@slidecraft/pptx-core';
import { cleanFile } from './clean.js';
import { baseName, invalid } from './common.js';
import { REL } from './rels.js';

export const MERGE_MIN_FILES = 2;
export const MERGE_MAX_FILES = 20;
/** Total size of the files merged at once (they are all held in memory). */
export const MERGE_MAX_BYTES = 300 * 1024 * 1024;

export interface MergeOptions {
  /** Called after each deck is added (done decks, total decks). */
  onProgress?: (done: number, total: number) => void;
}

export interface MergeInput {
  /** File name, used for the deck's section. */
  name: string;
  bytes: Uint8Array;
}

export type MergeNoteCode = AppendNoteCode | 'MACROS_REMOVED' | 'ACTIVEX_REMOVED' | 'NO_SLIDES';

export interface MergeNote {
  /** 0-based position of the file in the input list. */
  file: number;
  code: MergeNoteCode;
  detail: string;
}

export interface MergedFile {
  name: string;
  kind: PackageKind;
  /** Slides this file contributed. */
  slides: number;
  /** 1-based slide numbers of its slides in the merged deck (empty when it had none). */
  range: [number, number] | null;
  /** Section the slides were put in. */
  section: string;
}

export interface MergeDecksReport {
  slideCount: number;
  files: MergedFile[];
  notes: MergeNote[];
  /** Identical images stored once. */
  duplicatesRemoved: number;
  /** Designs (master, theme and layouts) identical to an earlier deck's, stored once. */
  sharedDesigns: number;
  sizeAfter: number;
}

export interface MergeResult {
  bytes: Uint8Array;
  fileName: string;
  report: MergeDecksReport;
  verify: MergeReport;
}

const hasMacros = (pkg: PptxPackage): boolean =>
  pkg.kind === 'pptm' || pkg.relationships(pkg.mainPart).some((r) => r.type === REL.macros[0]);

const CONTROL_REL = REL.macros[2];
const hasActiveX = (pkg: PptxPackage): boolean =>
  pkg.listParts().some((p) => pkg.relationships(p).some((r) => r.type === CONTROL_REL));

/**
 * Merges 2-20 decks in the given order into one `.pptx` (Merge tool). Each deck keeps its own
 * design (layouts, masters, themes), media, charts, notes and comments; every deck becomes one
 * section named after its file. Macros are removed (reported). The output is verified slide by
 * slide against the inputs before it is returned.
 */
export function mergeDecks(files: readonly MergeInput[], options: MergeOptions = {}): MergeResult {
  if (!Array.isArray(files) || files.length < MERGE_MIN_FILES)
    throw invalid(`Choose at least ${MERGE_MIN_FILES} files to merge`, { files: files?.length });
  if (files.length > MERGE_MAX_FILES)
    throw invalid(`Merge up to ${MERGE_MAX_FILES} files at a time`, { files: files.length });
  const total = files.reduce((n, f) => n + (f?.bytes?.length ?? 0), 0);
  if (total > MERGE_MAX_BYTES)
    throw invalid(
      'These files add up to more than 300 MB, too much to merge in the browser at once. Merge fewer or smaller files (try Compress first).',
      { bytes: total },
    );
  const notes: MergeNote[] = [];
  const kinds: PackageKind[] = [];
  // macro-free copies of the inputs: the merge (and its verification) start from these
  const sources = files.map((f, i) => {
    const pkg = openPackage(f.bytes);
    kinds.push(pkg.kind);
    const macros = hasMacros(pkg);
    // ActiveX controls are dropped from every deck (as Clean file does), macros or not
    if (!macros && !hasActiveX(pkg)) return f.bytes;
    const clean = cleanFile(f.bytes, {
      fileName: f.name,
      notes: false,
      comments: false,
      metadata: false,
      customProperties: false,
      thumbnail: false,
      hiddenSlides: false,
      hyperlinks: false,
      macros: true,
    });
    notes.push(
      macros
        ? { file: i, code: 'MACROS_REMOVED', detail: 'macros and ActiveX controls removed' }
        : {
            file: i,
            code: 'ACTIVEX_REMOVED',
            detail: `${clean.report.activeX} ActiveX control(s) removed`,
          },
    );
    return clean.bytes;
  });

  let built = build(files, sources, kinds, true, options);
  if (!built.verify.ok) built = build(files, sources, kinds, false, {}); // never trust sharing blindly
  assertEditOk(built.verify);
  const { bytes, verify, merged, slideCount, dedupe, shared } = built;
  notes.push(...built.notes);
  return {
    bytes,
    fileName: 'merged.pptx',
    report: {
      slideCount,
      files: merged,
      notes,
      duplicatesRemoved: dedupe,
      sharedDesigns: shared,
      sizeAfter: bytes.length,
    },
    verify,
  };
}

interface Built {
  bytes: Uint8Array;
  verify: MergeReport;
  merged: MergedFile[];
  notes: MergeNote[];
  slideCount: number;
  dedupe: number;
  shared: number;
}

function build(
  files: readonly MergeInput[],
  sources: readonly Uint8Array[],
  kinds: readonly PackageKind[],
  shareDesigns: boolean,
  options: MergeOptions,
): Built {
  const notes: MergeNote[] = [];
  let shared = 0;
  const target = openPackage(sources[0]!);
  convertToPresentation(target);
  const sections: { name: string; slideIds: number[] }[] = [];
  const merged: MergedFile[] = [];
  let next = 1;
  const record = (i: number, slideIds: number[]) => {
    const section = baseName(files[i]!.name);
    if (slideIds.length === 0)
      notes.push({ file: i, code: 'NO_SLIDES', detail: 'the file has no slides' });
    else sections.push({ name: section, slideIds });
    merged.push({
      name: files[i]!.name,
      kind: kinds[i]!,
      slides: slideIds.length,
      range: slideIds.length ? [next, next + slideIds.length - 1] : null,
      section,
    });
    next += slideIds.length;
  };
  record(
    0,
    loadDeck(target).slides.map((s) => s.sldId),
  );
  options.onProgress?.(1, sources.length);
  const partMaps: (Map<string, string> | undefined)[] = [undefined];
  for (let i = 1; i < sources.length; i++) {
    const res = appendDeck(target, openPackage(sources[i]!), { shareDesigns });
    shared += res.sharedMasters;
    for (const [from, to] of res.shared) res.partMap.set(from, to);
    partMaps.push(res.partMap);
    options.onProgress?.(i + 1, sources.length);
    for (const n of res.notes) notes.push({ file: i, code: n.code, detail: n.detail });
    record(i, res.slideIds);
  }
  if (next === 1) throw invalid('None of these files has slides');
  setSections(target, sections);
  const dedupe = deduplicateMedia(target);
  const bytes = writePackage(target);
  for (const map of partMaps)
    for (const [from, to] of map ?? []) {
      const kept = dedupe.replaced.get(to);
      if (kept) map!.set(from, kept);
    }
  const verify = verifyMerge(sources, bytes, partMaps);
  return {
    bytes,
    verify,
    merged,
    notes,
    slideCount: next - 1,
    dedupe: dedupe.replaced.size,
    shared,
  };
}
