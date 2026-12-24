import { beginEdit, loadDeck, openPackage, verifyEdit } from '@slidecraft/pptx-core';
import type {
  Deck,
  DrawExpect,
  EditReport,
  Operation,
  PptxPackage,
  XmlDocument,
} from '@slidecraft/pptx-core';
import { assertScope } from '../scope/guard.js';
import { assertEditOk } from '@slidecraft/pptx-core';
import { ToolError, ToolErrorCode } from '../errors.js';
import { parseRanges } from '../file-tools/split.js';
import { imageSize } from '../file-tools/image-info.js';
import { flatShapes, partSet, relsPartOf } from '../fixers/common.js';
import { textWidthPt } from '../fit/estimate.js';
import type { FitArea } from '../fit/estimate.js';
import { fitSnapshot } from '../fit/report.js';

/** Nine places on a slide: top, middle, bottom by left, centre, right. */
export type MarkPosition = 'tl' | 'tc' | 'tr' | 'ml' | 'c' | 'mr' | 'bl' | 'bc' | 'br';
export const MARK_POSITIONS: readonly MarkPosition[] = [
  'tl', 'tc', 'tr', 'ml', 'c', 'mr', 'bl', 'bc', 'br',
]; // prettier-ignore

export type MarkSlides =
  { mode: 'all' } | { mode: 'allButFirst' } | { mode: 'range'; ranges: string };

export interface MarkLogo {
  bytes: Uint8Array;
  contentType: 'image/png' | 'image/jpeg';
}

export interface AddMarkOptions {
  fileName?: string;
  /** A logo picture (PNG or JPEG). */
  logo?: MarkLogo;
  /** Watermark text such as DRAFT or CONFIDENTIAL (used when there is no logo). */
  text?: string;
  /** Default: bottom right for a logo, the centre for text. */
  position?: MarkPosition;
  /** Share of the slide's width: logos default 12 (3 to 60), text 60 when centred, else 24. */
  size?: number;
  /** Percent 5 to 100; default 100 for a logo, 20 for text. */
  opacity?: number;
  /** Distance from the slide edge in inches (default 0.3). */
  margin?: number;
  slides?: MarkSlides;
  /** `slides`: a shape on each slide (default, visible whatever the layout); `master`: on the slide master(s). */
  place?: 'slides' | 'master';
  /** Centred text turned 30 degrees (default true for centred text, false elsewhere). */
  diagonal?: boolean;
  /** Move to the next free corner when the place is taken by text or pictures (default true). */
  avoidOverlap?: boolean;
  /** Alt text of a logo (default "Logo"). */
  altText?: string;
}

export interface MarkMove {
  slide: number;
  from: MarkPosition;
  to: MarkPosition;
}

export interface AddMarkReport {
  kind: 'logo' | 'text';
  place: 'slides' | 'master';
  /** The place most slides got. */
  position: MarkPosition;
  /** Slides that got the mark (slides mode) or the slides the master mark shows on. */
  slides: number[];
  /** Slides that needed another place because the chosen one was taken. */
  moved: MarkMove[];
  /** Slides without the mark and why. */
  skipped: Array<{ slide: number; reason: string }>;
  /** Master mode: slides whose layout or own setting hides master shapes (no mark there). */
  hiddenByLayout: number[];
  /** Master mode: slides where the mark sits on text or a picture. */
  overlapping: number[];
  notes: string[];
}

export interface AddMarkResult {
  bytes: Uint8Array;
  report: AddMarkReport;
  verify: EditReport;
}

const invalid = (message: string, detail?: Record<string, unknown>): ToolError =>
  new ToolError(ToolErrorCode.INVALID_OPTION, message, detail);

const EMU_PER_PT = 12700;
const EMU_PER_INCH = 914400;
const GAP_PT = 4;
const NAME_LOGO = 'Logo';
const NAME_TEXT = 'Watermark';

const POS: Record<MarkPosition, [number, number]> = {
  tl: [0, 0], tc: [1, 0], tr: [2, 0],
  ml: [0, 1], c: [1, 1], mr: [2, 1],
  bl: [0, 2], bc: [1, 2], br: [2, 2],
}; // prettier-ignore

/** The other places in the order to try them: nearest first, corners before edge middles. */
export function fallbackOrder(from: MarkPosition): MarkPosition[] {
  const [fx, fy] = POS[from];
  const corner = (p: MarkPosition): number => (POS[p][0] !== 1 && POS[p][1] !== 1 ? 0 : 1);
  return MARK_POSITIONS.filter((p) => p !== from && p !== 'c').sort(
    (a, b) =>
      corner(a) - corner(b) ||
      Math.hypot(POS[a][0] - fx, POS[a][1] - fy) - Math.hypot(POS[b][0] - fx, POS[b][1] - fy) ||
      Math.abs(POS[a][1] - fy) - Math.abs(POS[b][1] - fy) ||
      MARK_POSITIONS.indexOf(a) - MARK_POSITIONS.indexOf(b),
  );
}

interface Mark {
  /** Size in EMU. */
  cx: number;
  cy: number;
  /** Text: font size (pt). */
  fontSize?: number;
  rotation: number;
}

function clampNumber(name: string, v: unknown, min: number, max: number): number | undefined {
  if (v === undefined) return undefined;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max)
    throw invalid(`${name} must be a number from ${min} to ${max}`, { [name]: v });
  return v;
}

function slideList(deck: Deck, slides: MarkSlides | undefined): number[] {
  const n = deck.slides.length;
  const all = Array.from({ length: n }, (_, i) => i + 1);
  const s = slides ?? { mode: 'all' };
  if (s.mode === 'all') return all;
  if (s.mode === 'allButFirst') return all.slice(1);
  if (s.mode === 'range')
    return [...new Set(parseRanges(s.ranges, n).flat())].sort((a, b) => a - b);
  throw invalid('Choose all slides, all but the first, or a range');
}

/** Where the mark's top-left corner goes (EMU) for a place, given slide size, mark size, margin. */
export function placeAt(
  p: MarkPosition,
  slide: { cx: number; cy: number },
  mark: { cx: number; cy: number },
  margin: number,
): { x: number; y: number } {
  const [col, row] = POS[p];
  const x = col === 0 ? margin : col === 1 ? (slide.cx - mark.cx) / 2 : slide.cx - mark.cx - margin;
  const y = row === 0 ? margin : row === 1 ? (slide.cy - mark.cy) / 2 : slide.cy - mark.cy - margin;
  return { x: Math.round(x), y: Math.round(y) };
}

/** Areas of text and pictures on each slide (pt), where a mark should not land. */
function occupancy(deck: Deck): Map<number, FitArea[]> {
  const out = new Map<number, FitArea[]>();
  const snap = fitSnapshot(deck);
  const sw = deck.slideSize.cx / EMU_PER_PT;
  const sh = deck.slideSize.cy / EMU_PER_PT;
  const push = (slide: number, a: FitArea): void => {
    if (a.w <= 0 || a.h <= 0) return;
    if (a.w * a.h > 0.6 * sw * sh) return; // a background, not content
    (out.get(slide) ?? out.set(slide, []).get(slide)!).push(a);
  };
  for (const f of [...snap.shapes.values(), ...(snap.obstacles?.values() ?? [])])
    push(f.slide, f.ink ?? f.area);
  for (const slide of deck.slides)
    for (const s of flatShapes(slide.shapes)) {
      if (s.hidden || (s.kind !== 'picture' && s.kind !== 'table' && s.kind !== 'chart')) continue;
      let b;
      try {
        b = deck.resolveShape(s.id).bounds.value;
      } catch {
        continue;
      }
      if (b)
        push(slide.index, {
          x: b.x / EMU_PER_PT,
          y: b.y / EMU_PER_PT,
          w: b.cx / EMU_PER_PT,
          h: b.cy / EMU_PER_PT,
        });
    }
  return out;
}

const hits = (a: FitArea, list: readonly FitArea[]): boolean =>
  list.some(
    (b) =>
      a.x < b.x + b.w + GAP_PT &&
      b.x < a.x + a.w + GAP_PT &&
      a.y < b.y + b.h + GAP_PT &&
      b.y < a.y + a.h + GAP_PT,
  );

/** The mark's size from the options and the slide. */
function sizeMark(
  deck: Deck,
  o: { logo?: MarkLogo; text: string; size: number; diagonal: boolean },
): Mark {
  const W = deck.slideSize.cx;
  const H = deck.slideSize.cy;
  if (o.logo) {
    const dims = imageSize(o.logo.bytes);
    if (!dims) throw invalid('The logo is not a readable PNG or JPEG picture');
    let cx = (W * o.size) / 100;
    let cy = (cx * dims.height) / dims.width;
    if (cy > H * 0.3) {
      cy = H * 0.3;
      cx = (cy * dims.width) / dims.height;
    }
    return { cx: Math.max(1, Math.round(cx)), cy: Math.max(1, Math.round(cy)), rotation: 0 };
  }
  const targetPt = (W / EMU_PER_PT) * (o.size / 100);
  const unit = Math.max(1, textWidthPt(o.text, undefined, true, 100));
  let font = Math.min(160, Math.max(8, (targetPt / unit) * 100));
  // never wider than the slide once turned
  const maxPt = (W / EMU_PER_PT) * (o.diagonal ? 0.8 : 0.9);
  if (textWidthPt(o.text, undefined, true, font) > maxPt) font = Math.max(8, (maxPt / unit) * 100);
  font = Math.round(font * 2) / 2;
  const w = textWidthPt(o.text, undefined, true, font) * 1.12 + 14.4;
  const h = font * 1.2 * 1.1 + 7.2;
  return {
    cx: Math.round(w * EMU_PER_PT),
    cy: Math.round(h * EMU_PER_PT),
    fontSize: font,
    rotation: o.diagonal ? -30 : 0,
  };
}

/** Plain words for a place. */
export const POSITION_LABEL: Record<MarkPosition, string> = {
  tl: 'top left', tc: 'top centre', tr: 'top right',
  ml: 'middle left', c: 'the centre', mr: 'middle right',
  bl: 'bottom left', bc: 'bottom centre', br: 'bottom right',
}; // prettier-ignore

/**
 * Puts a logo (a native picture with alt text) or a watermark text (a native text box in a theme
 * font and colour) on slides, or on the slide master. A logo or corner text moves to the next
 * free corner when the place is taken by text or pictures; content is never moved. The same
 * place is used on every slide where it is free. Centred watermarks sit across the slide on
 * purpose. Every change is verified against the input.
 */
export function addMark(input: Uint8Array, options: AddMarkOptions): AddMarkResult {
  const pkg = openPackage(input);
  const deck = loadDeck(pkg);
  const text = (options.text ?? '').replace(/\s+/g, ' ').trim();
  if (!options.logo && text === '') throw invalid('Give a logo or the watermark text');
  if (text.length > 60) throw invalid('Watermark text can have at most 60 characters');
  const kind: 'logo' | 'text' = options.logo ? 'logo' : 'text';
  const place = options.place ?? 'slides';
  if (place !== 'slides' && place !== 'master')
    throw invalid('Place the mark on the slides or the master');
  if (options.position !== undefined && !MARK_POSITIONS.includes(options.position))
    throw invalid('Unknown place', { position: options.position });
  const position = options.position ?? (kind === 'logo' ? 'br' : 'c');
  const diagonal = options.diagonal ?? (kind === 'text' && position === 'c');
  const size =
    clampNumber('size', options.size, kind === 'logo' ? 3 : 5, 90) ??
    (kind === 'logo' ? 12 : diagonal ? 60 : 24);
  const opacity = clampNumber('opacity', options.opacity, 5, 100) ?? (kind === 'logo' ? 100 : 20);
  const marginIn = clampNumber('margin', options.margin, 0, 3) ?? 0.3;
  const margin = Math.round(marginIn * EMU_PER_INCH);
  const avoid = options.avoidOverlap ?? true;
  const alt = (options.altText ?? '').trim() || (kind === 'logo' ? 'Logo' : '');
  if (alt.length > 255) throw invalid('Alt text can have at most 255 characters');
  if (deck.slides.length === 0) throw invalid('The deck has no slides');

  const mark = sizeMark(deck, {
    ...(options.logo ? { logo: options.logo } : {}),
    text,
    size,
    diagonal,
  });
  const slideSize = deck.slideSize;
  const rectAt = (p: MarkPosition): FitArea => {
    const at = placeAt(p, slideSize, mark, margin);
    return {
      x: at.x / EMU_PER_PT,
      y: at.y / EMU_PER_PT,
      w: mark.cx / EMU_PER_PT,
      h: mark.cy / EMU_PER_PT,
    };
  };
  const report: AddMarkReport = {
    kind,
    place,
    position,
    slides: [],
    moved: [],
    skipped: [],
    hiddenByLayout: [],
    overlapping: [],
    notes: [],
  };
  const chosen = slideList(deck, options.slides);
  if (chosen.length === 0) throw invalid('No slides chosen');
  const busy = occupancy(deck);
  const shapeOp = (slide: number, p: MarkPosition, master?: number): Operation => {
    const at = placeAt(p, slideSize, mark, margin);
    const bounds = { x: at.x, y: at.y, cx: mark.cx, cy: mark.cy };
    if (options.logo)
      return {
        op: 'addPicture',
        slide,
        ...(master !== undefined ? { master } : {}),
        name: NAME_LOGO,
        altText: alt,
        bounds,
        image: { bytes: options.logo.bytes, contentType: options.logo.contentType },
        ...(opacity < 100 ? { opacity } : {}),
      };
    return {
      op: 'addShapes',
      slide,
      ...(master !== undefined ? { master } : {}),
      group: null,
      shapes: [drawn(p, bounds)],
    };
  };
  const drawn = (p: MarkPosition, bounds: { x: number; y: number; cx: number; cy: number }) => ({
    name: NAME_TEXT,
    geometry: 'textBox' as const,
    bounds,
    ...(mark.rotation ? { rotation: mark.rotation } : {}),
    text: {
      anchor: 'ctr' as const,
      paragraphs: [
        {
          text,
          size: mark.fontSize!,
          bold: true,
          colour: { scheme: 'tx1', alpha: opacity },
          align: (POS[p][0] === 0 ? 'l' : POS[p][0] === 2 ? 'r' : 'ctr') as 'l' | 'r' | 'ctr',
        },
      ],
    },
  });

  const masterBefore = markCounts(pkg, deck.masterParts, kind === 'logo' ? NAME_LOGO : NAME_TEXT);
  const edit = beginEdit(deck);
  const expected = new Map<number, DrawExpect[]>();
  const expect = (slide: number, p: MarkPosition): DrawExpect => {
    const at = placeAt(p, slideSize, mark, margin);
    const bounds = { x: at.x, y: at.y, cx: mark.cx, cy: mark.cy };
    return options.logo
      ? {
          group: null,
          shapes: [],
          picture: {
            name: NAME_LOGO,
            altText: alt,
            bounds,
            bytes: options.logo.bytes,
            ...(opacity < 100 ? { opacity } : {}),
          },
        }
      : { group: null, shapes: [drawn(p, bounds)] };
  };

  if (place === 'master') {
    for (let m = 1; m <= deck.masterParts.length; m++) edit.apply([shapeOp(1, position, m)]);
    const area = rectAt(position);
    for (const i of chosen) {
      const slide = deck.slides[i - 1]!;
      const shows =
        deck.showsMasterShapes(slide.partName) &&
        (slide.layoutPart === null || deck.showsMasterShapes(slide.layoutPart));
      if (!shows) report.hiddenByLayout.push(i);
      else if (hits(area, busy.get(i) ?? [])) report.overlapping.push(i);
      report.slides.push(i);
    }
    if (report.hiddenByLayout.length)
      report.notes.push(
        `${report.hiddenByLayout.length} slide${report.hiddenByLayout.length === 1 ? '' : 's'} hide the master's shapes, so the mark does not show there. Add it to the slides to cover them.`,
      );
    if (options.slides && options.slides.mode !== 'all')
      report.notes.push(
        'A mark on the master shows on every slide that uses it, so the slide choice does not apply.',
      );
  } else {
    // one place for every slide where it is free, else per slide the next free one
    const free = new Map<MarkPosition, number>();
    const order: MarkPosition[] =
      avoid && position !== 'c' && !diagonal ? [position, ...fallbackOrder(position)] : [position];
    for (const p of order)
      free.set(p, chosen.filter((i) => !hits(rectAt(p), busy.get(i) ?? [])).length);
    let best = position;
    // keep the chosen place unless it is taken on more than half of the slides
    if (avoid && order.length > 1 && (free.get(position) ?? 0) * 2 < chosen.length) {
      let top = free.get(position) ?? 0;
      for (const p of order) {
        const n = free.get(p) ?? 0;
        if (n > top) {
          top = n;
          best = p;
        }
      }
    }
    report.position = best;
    for (const i of chosen) {
      let at: MarkPosition | null = best;
      if (avoid && order.length > 1 && hits(rectAt(best), busy.get(i) ?? [])) {
        at = order.find((p) => !hits(rectAt(p), busy.get(i) ?? [])) ?? null;
      }
      if (at === null) {
        report.skipped.push({
          slide: i,
          reason: 'No free corner: text or pictures are in every place, so nothing was added',
        });
        continue;
      }
      if (at !== best) report.moved.push({ slide: i, from: best, to: at });
      edit.apply([shapeOp(i, at)]);
      expected.set(i, [expect(i, at)]);
      report.slides.push(i);
    }
    if (best !== position)
      report.notes.push(
        `${POSITION_LABEL[position][0]!.toUpperCase()}${POSITION_LABEL[position].slice(1)} is taken on most slides, so the mark went to ${POSITION_LABEL[best]}.`,
      );
    if (kind === 'text' && diagonal)
      report.notes.push('The watermark runs across the slide on purpose, so it can sit over text.');
  }
  if (report.slides.length === 0)
    throw invalid('There was no free place for the mark on the chosen slides');

  const bytes = edit.write();
  const parts = [
    ...(place === 'master'
      ? deck.masterParts.flatMap((p) => [p, relsPartOf(p)])
      : report.slides.flatMap((i) => [
          deck.slides[i - 1]!.partName,
          relsPartOf(deck.slides[i - 1]!.partName),
        ])),
  ];
  const verify = verifyEdit(input, bytes, {
    allowedParts: partSet(parts),
    partMayBeAdded: (p) => p.toLowerCase().startsWith('/ppt/media/'),
    ...(place === 'slides' ? { expectedAddedShapes: expected } : {}),
  });
  assertEditOk(verify);
  assertScope('addMark', input, bytes);
  if (place === 'master')
    checkMasters(
      masterBefore,
      markCounts(openPackage(bytes), deck.masterParts, kind === 'logo' ? NAME_LOGO : NAME_TEXT),
    );
  return { bytes, report, verify };
}

/** How many shapes of the mark's name each master part holds. */
function markCounts(pkg: PptxPackage, parts: readonly string[], name: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const part of parts) {
    let n = 0;
    const walk = (el: XmlDocument['root']): void => {
      if (
        el.name.split(':').pop() === 'cNvPr' &&
        el.attrs.some(([k, v]) => k === 'name' && v === name)
      )
        n++;
      for (const c of el.children) if (c.type === 'element') walk(c);
    };
    walk(pkg.getXml(part).root);
    out.set(part, n);
  }
  return out;
}

/** Every master got exactly one new shape of the mark's name. */
function checkMasters(before: Map<string, number>, after: Map<string, number>): void {
  for (const [part, n] of before)
    if (after.get(part) !== n + 1)
      throw new ToolError(ToolErrorCode.RECHECK_FAILED, `The mark is missing on ${part}`, { part });
}
