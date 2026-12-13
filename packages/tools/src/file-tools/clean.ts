import {
  assertEditOk,
  loadDeck,
  openPackage,
  removeComments,
  removeCustomProperties,
  removeHyperlinks,
  removeMacros,
  removeMetadata,
  removeNotes,
  removeSlides,
  removeThumbnail,
  removeTrackingData,
  pruneUnreachable,
  verifyStructure,
  writePackage,
} from '@slidecraft/pptx-core';
import type { StructureReport } from '@slidecraft/pptx-core';
import { baseName, extOf, flag, isRels } from './common.js';
import { isSlideLike, REL } from './rels.js';

export interface CleanOptions {
  /** Original file name, used for the output name. */
  fileName?: string;
  /** Speaker notes (default false). */
  notes?: boolean;
  /** Comments, legacy and modern (default true). */
  comments?: boolean;
  /** Author, last modified by, revision, keywords, comments field, company, manager, template (default true). */
  metadata?: boolean;
  /** With `metadata`: the title too (default false). */
  title?: boolean;
  /** Custom document properties (default true). */
  customProperties?: boolean;
  /** The saved preview picture (default true). */
  thumbnail?: boolean;
  /** Hidden slides (default false). */
  hiddenSlides?: boolean;
  /** Hyperlinks (default false). */
  hyperlinks?: boolean;
  /** With `hyperlinks`: keep links that jump to another slide (default true). */
  keepSlideJumps?: boolean;
  /** Macros and ActiveX controls (default true). */
  macros?: boolean;
}

export interface CleanReport {
  /** Something was removed. */
  changed: boolean;
  /** Slides whose notes page was removed. */
  notes: number;
  comments: number;
  metadataFields: string[];
  /** Editing history and add-in data removed with the metadata (revision info, change history, custom XML). */
  trackingParts: string[];
  customProperties: boolean;
  thumbnail: boolean;
  /** Original 1-based indexes of the hidden slides removed. */
  hiddenSlides: number[];
  /** Links on other slides that jumped to a removed hidden slide (removed). */
  linksToRemovedSlides: number;
  hyperlinks: number;
  keptSlideJumps: number;
  /** A VBA project was removed. */
  macros: boolean;
  activeX: number;
  /** Links and actions that ran a macro (removed with the macros). */
  macroLinks: number;
  convertedToPptx: boolean;
  /** Slides (output numbering) whose animations targeted a removed control (animations removed). */
  animationsRemoved: number[];
  /** Linked (not embedded) objects pointing outside the file; reported, not removed. */
  externalLinks: { slide: number; target: string }[];
  /** Parts left unused and removed. */
  prunedParts: string[];
  sizeBefore: number;
  sizeAfter: number;
}

export interface CleanResult {
  bytes: Uint8Array;
  fileName: string;
  report: CleanReport;
  verify: StructureReport;
}

/**
 * Removes hidden clutter and private data from a deck (Clean file tool). The output is verified
 * against the original: kept slides must be identical apart from removed links.
 */
export function cleanFile(bytes: Uint8Array, options: CleanOptions = {}): CleanResult {
  const o = {
    notes: flag(options, 'notes', false),
    comments: flag(options, 'comments', true),
    metadata: flag(options, 'metadata', true),
    title: flag(options, 'title', false),
    customProperties: flag(options, 'customProperties', true),
    thumbnail: flag(options, 'thumbnail', true),
    hiddenSlides: flag(options, 'hiddenSlides', false),
    hyperlinks: flag(options, 'hyperlinks', false),
    keepSlideJumps: flag(options, 'keepSlideJumps', true),
    macros: flag(options, 'macros', true),
  };
  const opkg = openPackage(bytes);
  const original = loadDeck(opkg);
  const externalLinks: CleanReport['externalLinks'] = [];
  for (const s of original.slides)
    for (const r of opkg.relationships(s.partName))
      if (r.type === REL.oleObject && r.targetMode === 'External')
        externalLinks.push({ slide: s.index, target: r.target });

  const pkg = openPackage(bytes);
  const report: CleanReport = {
    changed: false,
    notes: 0,
    comments: 0,
    metadataFields: [],
    trackingParts: [],
    customProperties: false,
    thumbnail: false,
    hiddenSlides: [],
    linksToRemovedSlides: 0,
    hyperlinks: 0,
    keptSlideJumps: 0,
    macros: false,
    activeX: 0,
    macroLinks: 0,
    convertedToPptx: false,
    animationsRemoved: [],
    externalLinks,
    prunedParts: [],
    sizeBefore: bytes.length,
    sizeAfter: bytes.length,
  };
  const pruned = (list: string[]): void => {
    for (const x of list) report.prunedParts.push(x);
  };

  if (o.hiddenSlides) {
    const hidden = original.slides.filter((s) => s.hidden).map((s) => s.index);
    if (hidden.length > 0) {
      const r = removeSlides(pkg, hidden);
      report.hiddenSlides = r.removed;
      report.linksToRemovedSlides = r.linksRemoved;
      pruned(r.prunedParts);
    }
  }
  if (o.notes) {
    const r = removeNotes(pkg);
    report.notes = r.slides;
    pruned(r.prunedParts);
  }
  if (o.comments) {
    const r = removeComments(pkg);
    report.comments = r.comments;
    pruned(r.prunedParts);
  }
  if (o.hyperlinks) {
    const r = removeHyperlinks(pkg, { keepSlideJumps: o.keepSlideJumps });
    report.hyperlinks = r.removed;
    report.keptSlideJumps = r.kept;
  }
  if (o.macros) {
    const r = removeMacros(pkg);
    report.macros = r.vbaProject;
    report.activeX = r.activeX;
    report.macroLinks = r.macroLinks;
    report.convertedToPptx = r.convertedToPptx;
    report.animationsRemoved = r.timingRemoved;
    pruned(r.prunedParts);
  }
  if (o.metadata) {
    report.metadataFields = removeMetadata(pkg, { title: o.title }).fields;
    report.trackingParts = removeTrackingData(pkg);
    pruned(report.trackingParts);
  }
  if (o.customProperties) report.customProperties = removeCustomProperties(pkg);
  if (o.thumbnail) report.thumbnail = removeThumbnail(pkg);
  pruned(pruneUnreachable(pkg));

  const out = writePackage(pkg);
  report.sizeAfter = out.length;
  report.changed =
    report.hiddenSlides.length > 0 ||
    report.notes > 0 ||
    report.comments > 0 ||
    report.hyperlinks > 0 ||
    report.macros ||
    report.activeX > 0 ||
    report.macroLinks > 0 ||
    report.convertedToPptx ||
    report.metadataFields.length > 0 ||
    report.trackingParts.length > 0 ||
    report.customProperties ||
    report.thumbnail ||
    report.prunedParts.length > 0;

  const hidden = new Set(report.hiddenSlides);
  const tracking = new Set(report.trackingParts.map((p) => p.toLowerCase()));
  const ignoreRelTypes: string[] = [];
  if (o.notes) ignoreRelTypes.push(REL.notesSlide);
  if (o.comments) ignoreRelTypes.push(...REL.comments);
  if (o.customProperties) ignoreRelTypes.push(REL.customProps);
  if (o.thumbnail) ignoreRelTypes.push(REL.thumbnail);
  if (o.macros) ignoreRelTypes.push(...REL.macros);
  if (o.hyperlinks) ignoreRelTypes.push(REL.hyperlink);
  const verify = verifyStructure(bytes, out, {
    keptSlides: original.slides.map((s) => s.index).filter((i) => !hidden.has(i)),
    mayChange: (p) =>
      isRels(p) ||
      p === opkg.mainPart ||
      isSlideLike(opkg.contentType(p)) ||
      (o.metadata && p.toLowerCase().startsWith('/docprops/')),
    // pictures of removed ActiveX controls; editing history and custom XML (metadata)
    mayRemove: (p, ct) =>
      (report.activeX > 0 && !!ct?.startsWith('image/')) || tracking.has(p.toLowerCase()),
    ignoreRelTypes,
    notesRemoved: o.notes,
    hyperlinksRemoved: o.hyperlinks || report.linksToRemovedSlides > 0 || report.macroLinks > 0,
    kind: report.convertedToPptx ? 'pptx' : opkg.kind,
  });
  assertEditOk(verify);
  const kind = report.convertedToPptx ? 'pptx' : opkg.kind;
  return {
    bytes: out,
    fileName: `${baseName(options.fileName)}-clean.${extOf(kind)}`,
    report,
    verify,
  };
}
