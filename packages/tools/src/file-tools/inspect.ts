import { loadDeck, openPackage, PptxError } from '@slidecraft/pptx-core';
import type { PackageKind } from '@slidecraft/pptx-core';
import { ToolError } from '../errors.js';
import { REL } from './rels.js';

/** Largest file the browser tools accept. */
export const MAX_INPUT_BYTES = 150 * 1024 * 1024;

/** A plain-language problem with a way forward. */
export interface FileProblem {
  code: string;
  title: string;
  detail: string;
}

export interface FileInfo {
  kind: PackageKind;
  slides: number;
  hiddenSlides: number;
  sections: number;
  /** The deck holds macros (VBA). Clean file and Merge remove them; other tools keep them. */
  macros: boolean;
  /** Plain notes for the page (template, show, macros, no slides). */
  notes: string[];
}

export type InspectResult = { ok: true; info: FileInfo } | { ok: false; problem: FileProblem };

const WORD = 'wordprocessingml';
const EXCEL = 'spreadsheetml';
const DAMAGED: Omit<FileProblem, 'code'> = {
  title: 'This file looks damaged',
  detail:
    'We could not read it as a PowerPoint deck. Open it in PowerPoint, save a fresh copy as .pptx and try again.',
};

/** Plain-language message for any error a file tool throws. */
export function describeFileError(e: unknown): FileProblem {
  const code = e instanceof PptxError || e instanceof ToolError ? e.code : 'UNKNOWN';
  const p = (title: string, detail: string): FileProblem => ({ code, title, detail });
  switch (code) {
    case 'ENCRYPTED':
    case 'ZIP_ENCRYPTED_ENTRY':
      return p(
        'This file is password-protected',
        'Remove the password in PowerPoint (File, Info, Protect Presentation), save, and try again.',
      );
    case 'LEGACY_PPT':
      return p(
        'Old .ppt files are not supported yet',
        'Open it in PowerPoint and choose File, Save As, PowerPoint Presentation (.pptx), then try again.',
      );
    case 'STRICT_OOXML':
      return p(
        'This file uses Strict Open XML',
        'Save it in PowerPoint as a regular PowerPoint Presentation (.pptx) and try again.',
      );
    case 'UNSUPPORTED_FORMAT': {
      const ct = String((e as PptxError).detail?.contentType ?? '');
      if (ct.includes(WORD))
        return p('This is a Word document', 'Choose a PowerPoint file (.pptx) instead.');
      if (ct.includes(EXCEL))
        return p('This is an Excel workbook', 'Choose a PowerPoint file (.pptx) instead.');
      return p(
        'This is not a PowerPoint deck',
        'The file opened, but it has no presentation inside. Choose a .pptx file.',
      );
    }
    case 'MISSING_MAIN_PART':
    case 'MISSING_CONTENT_TYPES':
      return p(
        'This is not a PowerPoint deck',
        'The file opened, but it has no presentation inside. Choose a .pptx file.',
      );
    case 'ZIP_TOO_MANY_ENTRIES':
    case 'ZIP_TOO_LARGE':
    case 'ZIP_ENTRY_TOO_LARGE':
    case 'ZIP_RATIO_EXCEEDED':
    case 'ZIP_TOO_LARGE_TO_WRITE':
      return p(
        'This deck is too big to handle in the browser',
        'Try Compress first, or split the deck, and try again.',
      );
    case 'EDIT_VERIFY_FAILED':
      return p(
        'We stopped to keep your deck safe',
        'The result did not pass our safety check, so nothing was changed. Your original file is untouched.',
      );
    case 'INVALID_OPTION':
      return p(
        'That did not work',
        e instanceof Error ? e.message : 'Check the options and try again.',
      );
    case 'NOT_ZIP':
    case 'ZIP_CORRUPT':
    case 'CRC_MISMATCH':
    case 'XML_MALFORMED':
    case 'XML_INVALID_CONTENT':
    case 'XML_DOCTYPE_FORBIDDEN':
    case 'ZIP_UNSAFE_PATH':
    case 'ZIP_DUPLICATE_ENTRY':
    case 'ZIP_UNSUPPORTED_METHOD':
      return { code, ...DAMAGED };
    default:
      return p(
        'Something went wrong',
        'We could not finish this file. Your original is untouched. Please try again.',
      );
  }
}

const startsWith = (b: Uint8Array, s: string): boolean =>
  b.length >= s.length && [...s].every((c, i) => b[i] === c.charCodeAt(0));

/**
 * Checks a file before any tool runs and says, in plain words, what is wrong and what to do:
 * empty, too large, a PDF or a Word/Excel file, an old .ppt, password-protected, damaged. A deck
 * that opens is described (slides, hidden slides, sections, macros) with notes for the page.
 */
export function inspectFile(bytes: Uint8Array): InspectResult {
  const fail = (code: string, title: string, detail: string): InspectResult => ({
    ok: false,
    problem: { code, title, detail },
  });
  if (bytes.length === 0)
    return fail('EMPTY', 'This file is empty', 'Choose a PowerPoint file with slides in it.');
  if (bytes.length > MAX_INPUT_BYTES)
    return fail(
      'TOO_LARGE',
      'This file is too large',
      'Files up to 150 MB work in the browser. Compress the pictures in PowerPoint or split the deck first.',
    );
  if (startsWith(bytes, '%PDF'))
    return fail(
      'PDF',
      'This is a PDF',
      'Use PDF to PPT to turn it into slides, then use this tool on the result.',
    );
  let info: FileInfo;
  try {
    const pkg = openPackage(bytes);
    const deck = loadDeck(pkg);
    const macros =
      pkg.kind === 'pptm' || pkg.relationships(pkg.mainPart).some((r) => r.type === REL.macros[0]);
    const notes: string[] = [];
    if (macros)
      notes.push(
        'This deck has macros. Clean file and Merge remove them and save a .pptx; the other tools keep them as they are.',
      );
    if (pkg.kind === 'potx')
      notes.push('This is a template (.potx). Results stay templates; Merge saves a .pptx.');
    if (pkg.kind === 'ppsx')
      notes.push('This is a slide show (.ppsx). Results stay shows; Merge saves a .pptx.');
    if (deck.slides.length === 0) notes.push('This deck has no slides.');
    info = {
      kind: pkg.kind,
      slides: deck.slides.length,
      hiddenSlides: deck.slides.filter((s) => s.hidden).length,
      sections: deck.sections.filter((s) => s.slideIndexes.length > 0).length,
      macros,
      notes,
    };
  } catch (e) {
    if (!(e instanceof PptxError)) throw e;
    return { ok: false, problem: describeFileError(e) };
  }
  return { ok: true, info };
}
