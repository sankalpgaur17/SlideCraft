export const MAX_FILE_BYTES = 150 * 1024 * 1024;

export interface Problem {
  title: string;
  detail: string;
}

const POWERPOINT = /\.(pptx|pptm|potx|ppsx)$/i;

/** Checks a picked file before reading it; `null` when it may be opened. */
export function checkFile(file: { name: string; size: number }): Problem | null {
  if (/\.(ppt|pps|pot)$/i.test(file.name)) return messageFor('LEGACY_PPT');
  if (!POWERPOINT.test(file.name))
    return {
      title: 'This isn’t a PowerPoint file',
      detail:
        'Choose a .pptx file. You can save other formats as .pptx from PowerPoint, Keynote or Google Slides.',
    };
  if (file.size > MAX_FILE_BYTES)
    return {
      title: 'This file is too large',
      detail:
        'Files up to 150 MB can be fixed in the browser. Try compressing images in PowerPoint first.',
    };
  if (file.size === 0)
    return { title: 'This file is empty', detail: 'Choose a PowerPoint file with slides in it.' };
  return null;
}

const DAMAGED: Problem = {
  title: 'This file looks damaged',
  detail:
    'We couldn’t read it as a PowerPoint deck. Open it in PowerPoint, save a fresh copy as .pptx and try again.',
};

/** Plain-language message for an engine error code (`PptxError` / `ToolError`). */
export function messageFor(code: string | null): Problem {
  switch (code) {
    case 'ENCRYPTED':
    case 'ZIP_ENCRYPTED_ENTRY':
      return {
        title: 'This file is password-protected',
        detail:
          'Remove the password in PowerPoint (File → Info → Protect Presentation), save, and try again.',
      };
    case 'LEGACY_PPT':
      return {
        title: 'Old .ppt files aren’t supported yet',
        detail:
          'Open it in PowerPoint and choose File → Save As → PowerPoint Presentation (.pptx), then try again.',
      };
    case 'STRICT_OOXML':
      return {
        title: 'This file uses “Strict Open XML”',
        detail: 'Save it in PowerPoint as a regular PowerPoint Presentation (.pptx) and try again.',
      };
    case 'UNSUPPORTED_FORMAT':
    case 'MISSING_MAIN_PART':
    case 'MISSING_CONTENT_TYPES':
      return {
        title: 'This isn’t a PowerPoint deck',
        detail: 'The file opened, but it has no presentation inside. Choose a .pptx file.',
      };
    case 'NOT_ZIP':
    case 'ZIP_CORRUPT':
    case 'CRC_MISMATCH':
    case 'XML_MALFORMED':
    case 'XML_INVALID_CONTENT':
    case 'XML_DOCTYPE_FORBIDDEN':
    case 'ZIP_UNSAFE_PATH':
    case 'ZIP_DUPLICATE_ENTRY':
    case 'ZIP_UNSUPPORTED_METHOD':
      return DAMAGED;
    case 'ZIP_TOO_MANY_ENTRIES':
    case 'ZIP_TOO_LARGE':
    case 'ZIP_ENTRY_TOO_LARGE':
    case 'ZIP_RATIO_EXCEEDED':
    case 'ZIP_TOO_LARGE_TO_WRITE':
      return {
        title: 'This deck is too big to fix in the browser',
        detail: 'Try compressing images in PowerPoint, or split the deck, and try again.',
      };
    case 'EDIT_VERIFY_FAILED':
      return {
        title: 'We stopped to keep your deck safe',
        detail:
          'The fix didn’t pass our safety check, so nothing was changed. Your original file is untouched.',
      };
    case 'TIMEOUT':
      return {
        title: 'This file took too long',
        detail:
          'Try a smaller deck - for example, compress images in PowerPoint or split the deck.',
      };
    case 'WORKER_CRASHED':
    case 'WORKER_MESSAGE_ERROR':
      return {
        title: 'Your browser couldn’t finish this file',
        detail:
          'Close other tabs and try again, or try a smaller deck. Your original file is untouched.',
      };
    case 'INVALID_CHOICE':
      return {
        title: 'That font can’t be used',
        detail: 'Pick a heading and body font from the lists.',
      };
    default:
      return {
        title: 'Something went wrong',
        detail: 'We couldn’t fix this file. Your original is untouched - please try again.',
      };
  }
}

const MIME: Record<string, string> = {
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  pptm: 'application/vnd.ms-powerpoint.presentation.macroEnabled.12',
  potx: 'application/vnd.openxmlformats-officedocument.presentationml.template',
  ppsx: 'application/vnd.openxmlformats-officedocument.presentationml.slideshow',
};

/** Official MIME type for a PowerPoint file name (by extension; `.pptx` when unknown). */
export const mimeFor = (name: string): string =>
  MIME[/\.([^.]+)$/.exec(name)?.[1]?.toLowerCase() ?? ''] ?? MIME.pptx!;

/** `deck.pptx` → `deck-fixed.pptx` (keeps the original extension). */
export function fixedName(name: string): string {
  const m = /^(.*?)(\.[^.]+)?$/.exec(name);
  const base = m?.[1] || 'presentation';
  const ext = m?.[2] ?? '.pptx';
  return `${base}-fixed${ext}`;
}

const KEPT_REASONS: Record<string, string> = {
  monospace: 'Code or data font',
  symbol: 'Symbol or icon font',
  wordart: 'WordArt',
  field: 'Field (date, slide number)',
  chosen: 'Kept on purpose',
  noThemeFont: 'No theme font to point to',
  reviewReverted: 'Reverted after review',
};
const UNSURE_REASONS: Record<string, string> = {
  role: 'Not clearly a heading or body text',
  rareShortFont: 'Rare font on short text - maybe a deliberate accent',
  notAtTarget: 'Couldn’t be changed safely',
  wouldNotFit: 'Kept: the new font is wider and the text would no longer fit its box',
  wouldWrap: 'Kept: the text would wrap onto another line',
  wouldOverlap: 'Kept: the text would overlap other text',
};

export const keptReason = (r: string): string => KEPT_REASONS[r] ?? 'Kept on purpose';
export const unsureReason = (r: string): string => UNSURE_REASONS[r] ?? 'Needs your call';

const SCRIPT_NAMES: Record<string, string> = {
  Hans: 'Chinese (Simplified)',
  Hant: 'Chinese (Traditional)',
  Jpan: 'Japanese',
  Hang: 'Korean',
  Deva: 'Devanagari (Hindi)',
  Arab: 'Arabic',
  Hebr: 'Hebrew',
  Thai: 'Thai',
};
export const scriptName = (s: string): string => SCRIPT_NAMES[s] ?? s;
