import { imageRefs, loadDeck, openPackage, zipFiles } from '@slidecraft/pptx-core';
import { baseName, flag, invalid, pad } from './common.js';
import { FORMAT, formatText } from './extract-format.js';
import type { TextFormat } from './extract-format.js';
import { slideTexts } from './extract-text.js';

export type { TextFormat };

export interface ExtractOptions {
  fileName?: string;
  /** Pictures, original bytes (default true). */
  images?: boolean;
  /** Slide text (default true). */
  text?: boolean;
  /** Speaker notes (default true). */
  notes?: boolean;
  /** Default `markdown`. */
  textFormat?: TextFormat;
}

export interface ExtractedFile {
  name: string;
  bytes: Uint8Array;
  contentType: string;
}

export interface ExtractedImage {
  name: string;
  /** Part name inside the deck. */
  part: string;
  /** Slides (1-based) showing this picture. */
  slides: number[];
  size: number;
}

export interface ExtractReport {
  slideCount: number;
  images: ExtractedImage[];
  /** Picture uses that repeat an image already extracted (same bytes). */
  duplicateImages: number;
  /** Name of the text or notes file, when one was written. */
  textFile?: string;
  /** Slides without any text. */
  emptySlides: number[];
  /** Slides without notes. */
  slidesWithoutNotes: number[];
}

export interface ExtractResult {
  files: ExtractedFile[];
  zip?: Uint8Array;
  zipName?: string;
  report: ExtractReport;
}

const EXT_BY_TYPE: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpeg',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/tiff': 'tiff',
  'image/svg+xml': 'svg',
  'image/x-emf': 'emf',
  'image/x-wmf': 'wmf',
};

function hash(b: Uint8Array): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i]!, 0x01000193);
  return `${b.length}:${(h >>> 0).toString(16)}`;
}

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean =>
  a.length === b.length && a.every((x, i) => x === b[i]);

/** Pulls pictures, text and notes out of a deck (Extract tool). The deck itself is not changed. */
export function extractContent(bytes: Uint8Array, options: ExtractOptions = {}): ExtractResult {
  const wantImages = flag(options, 'images', true);
  const wantText = flag(options, 'text', true);
  const wantNotes = flag(options, 'notes', true);
  const format = options.textFormat ?? 'markdown';
  if (!Object.hasOwn(FORMAT, format))
    throw invalid(`Unknown text format "${String(format)}"`, { textFormat: format });
  if (!wantImages && !wantText && !wantNotes) throw invalid('Choose at least one thing to extract');

  const pkg = openPackage(bytes);
  const deck = loadDeck(pkg);
  const base = baseName(options.fileName);
  const files: ExtractedFile[] = [];
  const texts = slideTexts(deck);
  const report: ExtractReport = {
    slideCount: deck.slides.length,
    images: [],
    duplicateImages: 0,
    emptySlides: texts.filter((t) => t.blocks.length === 0).map((t) => t.index),
    slidesWithoutNotes: texts.filter((t) => t.notes === null).map((t) => t.index),
  };

  if (wantText || wantNotes) {
    const f = FORMAT[format];
    const name = `${base}-${wantText ? 'text' : 'notes'}.${f.ext}`;
    const content = formatText(format, base, texts, { text: wantText, notes: wantNotes });
    files.push({ name, bytes: new TextEncoder().encode(content), contentType: f.type });
    report.textFile = name;
  }

  if (wantImages) {
    const byHash = new Map<string, Array<{ bytes: Uint8Array; image: ExtractedImage }>>();
    const byPart = new Map<string, ExtractedImage>();
    for (const slide of deck.slides) {
      let n = 0;
      for (const part of imageRefs(pkg, slide.partName)) {
        const known = byPart.get(part);
        if (known) {
          if (!known.slides.includes(slide.index)) known.slides.push(slide.index);
          continue;
        }
        const data = pkg.getBytes(part);
        const h = hash(data);
        const same = byHash.get(h)?.find((x) => sameBytes(x.bytes, data));
        if (same) {
          report.duplicateImages++;
          if (!same.image.slides.includes(slide.index)) same.image.slides.push(slide.index);
          byPart.set(part, same.image);
          continue;
        }
        const contentType = pkg.contentType(part) ?? 'application/octet-stream';
        const dot = part.lastIndexOf('.');
        const ext =
          (dot > part.lastIndexOf('/') ? part.slice(dot + 1).toLowerCase() : '') ||
          EXT_BY_TYPE[contentType] ||
          'bin';
        const image: ExtractedImage = {
          name: `slide-${pad(slide.index)}-image-${++n}.${ext}`,
          part,
          slides: [slide.index],
          size: data.length,
        };
        byHash.set(h, [...(byHash.get(h) ?? []), { bytes: data, image }]);
        byPart.set(part, image);
        report.images.push(image);
        files.push({ name: image.name, bytes: data, contentType });
      }
    }
  }

  const result: ExtractResult = { files, report };
  if (files.length > 1) {
    result.zip = zipFiles(files);
    result.zipName = `${base}-extract.zip`;
  }
  return result;
}
